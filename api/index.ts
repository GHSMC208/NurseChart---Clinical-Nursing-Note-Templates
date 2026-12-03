import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8-hour shift session
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 10;

// Signing secret for stateless HMAC-SHA256 Bearer tokens.
// In Vercel production, set SESSION_SECRET in Environment Variables so tokens stay valid across cold starts.
const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = (process.env.SESSION_SECRET || '').trim();
  return configured.length > 0 ? configured : RUNTIME_FALLBACK_SECRET;
}

// Default initial Ward 208 administrator account (salted scrypt hash; never stored as plaintext).
const DEFAULT_ADMIN_USERNAME = 'w208';
const DEFAULT_PASSWORD_SALT = 'e690194f6974788714db2b8557831b1d';
const DEFAULT_PASSWORD_HASH =
  '2ccd28e91335f0fba651d451e0137676bd33f17855158302fe0f8ff670119dbaf91319d0b7a63870230cdb13e4d0de1468e2272f43e7bfe53b575486d872ab3d';

interface AdminAccount {
  username: string;
  normalizedUsername: string;
  role: 'admin';
  passwordSalt: string;
  passwordHash: string;
  source: 'env' | 'default';
  createdAt: number;
}

interface AdminSessionPayload {
  sid: string;
  sub: string;
  role: 'admin';
  iat: number;
  exp: number;
}

interface AuditEntry {
  id: string;
  timestamp: string;
  username: string;
  action: string;
  detail: string;
}

interface AuthedRequest extends Request {
  adminSession?: AdminSessionPayload;
}

// Normalized-username account registry prevents duplicate accounts and protects existing password hashes.
const adminAccounts = new Map<string, AdminAccount>();
let initializedEnvFingerprint = '';

const revokedSessionIds = new Map<string, number>();
const auditLog: AuditEntry[] = [];
const loginAttempts = new Map<string, number[]>();

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function parsePrehashedCredential(raw: string): { salt: string; hash: string } | null {
  const parts = raw.trim().split(':');
  if (parts.length !== 2) return null;
  const [salt, hash] = parts;
  if (!/^[a-f0-9]{16,128}$/i.test(salt) || !/^[a-f0-9]{64,256}$/i.test(hash)) {
    return null;
  }
  return { salt, hash };
}

/**
 * Idempotently initializes the initial administrator account if it does not already exist.
 * - Prevents duplicate admin entries by keying on lowercase username.
 * - Never overwrites an already-registered user's password hash.
 * - Honors ADMIN_USERNAME / ADMIN_PASSWORD_HASH / ADMIN_PASSWORD env overrides when provided.
 */
function ensureAdminAccountInitialized(): void {
  const envUsername = (process.env.ADMIN_USERNAME || '').trim();
  const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
  const envPasswordHash = (process.env.ADMIN_PASSWORD_HASH || '').trim();

  const targetUsername = envUsername || DEFAULT_ADMIN_USERNAME;
  const normalized = targetUsername.toLowerCase();
  const envFingerprint = `${normalized}|${Boolean(envPasswordHash)}|${Boolean(envPassword)}`;

  // Already initialized for this environment configuration and account exists — never overwrite
  if (initializedEnvFingerprint === envFingerprint && adminAccounts.has(normalized)) {
    return;
  }

  // Only register the account if it does not already exist
  if (!adminAccounts.has(normalized)) {
    let salt = DEFAULT_PASSWORD_SALT;
    let hash = DEFAULT_PASSWORD_HASH;
    let source: 'env' | 'default' = 'default';

    if (envPasswordHash.length > 0) {
      const parsed = parsePrehashedCredential(envPasswordHash);
      if (parsed) {
        salt = parsed.salt;
        hash = parsed.hash;
        source = 'env';
      }
    } else if (envPassword.length > 0) {
      salt = crypto.randomBytes(16).toString('hex');
      hash = hashPasswordScrypt(envPassword, salt);
      source = 'env';
    }

    adminAccounts.set(normalized, {
      username: targetUsername,
      normalizedUsername: normalized,
      role: 'admin',
      passwordSalt: salt,
      passwordHash: hash,
      source,
      createdAt: Date.now(),
    });
  }

  initializedEnvFingerprint = envFingerprint;
}

function verifyCredentials(username: string, password: string): AdminAccount | null {
  ensureAdminAccountInitialized();

  const normalized = username.trim().toLowerCase();
  const account = adminAccounts.get(normalized);

  // Always perform scrypt derivation to prevent timing side channels on unknown usernames
  const saltToUse = account ? account.passwordSalt : DEFAULT_PASSWORD_SALT;
  const expectedHashHex = account ? account.passwordHash : DEFAULT_PASSWORD_HASH;

  const derived = crypto.scryptSync(password, saltToUse, 64);
  const expected = Buffer.from(expectedHashHex, 'hex');
  const passwordMatches =
    derived.length === expected.length && crypto.timingSafeEqual(derived, expected);

  if (!account || !passwordMatches) {
    return null;
  }

  return account;
}

function signSessionToken(payload: AdminSessionPayload): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

function pruneRevokedSessions(now: number): void {
  for (const [sid, exp] of revokedSessionIds.entries()) {
    if (exp <= now) {
      revokedSessionIds.delete(sid);
    }
  }
}

function verifyBearerToken(authHeader: string | undefined): AdminSessionPayload | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const rawToken = authHeader.slice('Bearer '.length).trim();
  const parts = rawToken.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encodedPayload)
    .digest('base64url');

  if (!timingSafeStringEqual(providedSig, expectedSig)) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== 'object') return null;
  const payload = parsed as Partial<AdminSessionPayload>;

  if (
    typeof payload.sid !== 'string' ||
    typeof payload.sub !== 'string' ||
    payload.role !== 'admin' ||
    typeof payload.iat !== 'number' ||
    typeof payload.exp !== 'number'
  ) {
    return null;
  }

  const now = Date.now();
  if (now > payload.exp) return null;

  pruneRevokedSessions(now);
  if (revokedSessionIds.has(payload.sid)) return null;

  return payload as AdminSessionPayload;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return forwarded[0].split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const attempts = (loginAttempts.get(ip) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  loginAttempts.set(ip, attempts);
  return attempts.length >= RATE_LIMIT_MAX_ATTEMPTS;
}

function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const attempts = (loginAttempts.get(ip) || []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  attempts.push(now);
  loginAttempts.set(ip, attempts);
}

function clearFailedAttempts(ip: string): void {
  loginAttempts.delete(ip);
}

function appendAudit(username: string, action: string, detail: string): AuditEntry {
  const entry: AuditEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    username,
    action: action.slice(0, 80),
    detail: detail.slice(0, 200),
  };
  auditLog.unshift(entry);
  if (auditLog.length > 50) {
    auditLog.length = 50;
  }
  return entry;
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const session = verifyBearerToken(req.headers.authorization);
  if (!session) {
    res.status(401).json({ error: 'Admin authentication required. Please sign in again.' });
    return;
  }
  req.adminSession = session;
  next();
}

export function createAuthApp(): express.Express {
  ensureAdminAccountInitialized();

  const app = express();
  app.set('trust proxy', 1);

  // Prevent Vercel CDN or browser caching of auth/admin responses
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  // Serverless-safe JSON body parser (handles pre-parsed bodies on Vercel as well as raw streams)
  const jsonParser = express.json({ limit: '256kb' });
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    if (req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0) {
      next();
      return;
    }
    if (typeof req.body === 'string' && req.body.trim().length > 0) {
      try {
        req.body = JSON.parse(req.body);
        next();
        return;
      } catch {
        res.status(400).json({ error: 'Invalid JSON request payload.' });
        return;
      }
    }
    jsonParser(req, res, next);
  });

  // Health check endpoint for verifying backend readiness on Vercel & local Node
  app.get('/api/health', (_req: Request, res: Response) => {
    ensureAdminAccountInitialized();
    res.json({
      ok: true,
      service: 'nursechart-auth',
      runtime: process.env.VERCEL ? 'vercel' : 'node',
      sessionSecretConfigured: Boolean((process.env.SESSION_SECRET || '').trim()),
    });
  });

  // Auth: Login
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      res.status(429).json({
        error: 'Too many failed login attempts. Please wait 15 minutes before trying again.',
      });
      return;
    }

    const body = req.body as { username?: unknown; password?: unknown } | undefined;
    const username = typeof body?.username === 'string' ? body.username : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username.trim() || !password) {
      res.status(400).json({ error: 'Please enter both username and password.' });
      return;
    }

    const account = verifyCredentials(username, password);
    if (!account) {
      recordFailedAttempt(ip);
      res.status(401).json({ error: 'Invalid username or password. Please check your credentials and try again.' });
      return;
    }

    clearFailedAttempts(ip);

    const now = Date.now();
    const payload: AdminSessionPayload = {
      sid: crypto.randomBytes(24).toString('hex'),
      sub: account.username,
      role: account.role,
      iat: now,
      exp: now + SESSION_TTL_MS,
    };

    const token = signSessionToken(payload);
    appendAudit(account.username, 'Admin Sign In', 'Authenticated Ward Admin session started');

    res.json({
      token,
      user: {
        username: payload.sub,
        role: payload.role,
        issuedAt: payload.iat,
        expiresAt: payload.exp,
      },
    });
  });

  // Auth: Verify current session
  app.get('/api/auth/session', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.headers.authorization);
    if (!session) {
      res.status(401).json({ authenticated: false, error: 'Session expired or invalid.' });
      return;
    }
    res.json({
      authenticated: true,
      user: {
        username: session.sub,
        role: session.role,
        issuedAt: session.iat,
        expiresAt: session.exp,
      },
    });
  });

  // Auth: Logout (revokes current token ID)
  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.headers.authorization);
    if (session) {
      revokedSessionIds.set(session.sid, session.exp);
      appendAudit(session.sub, 'Admin Sign Out', 'Ended Ward Admin session');
    }
    res.json({ ok: true });
  });

  // Admin: Read audit log
  app.get('/api/admin/audit', requireAdmin, (_req: AuthedRequest, res: Response) => {
    res.json({ entries: auditLog });
  });

  // Admin: Append audit event
  app.post('/api/admin/audit', requireAdmin, (req: AuthedRequest, res: Response) => {
    const body = req.body as { action?: unknown; detail?: unknown } | undefined;
    const action = typeof body?.action === 'string' ? body.action.trim() : '';
    const detail = typeof body?.detail === 'string' ? body.detail.trim() : '';

    if (!action) {
      res.status(400).json({ error: 'Action label is required.' });
      return;
    }

    const entry = appendAudit(req.adminSession!.sub, action, detail);
    res.status(201).json({ entry });
  });

  // JSON 404 handler for unknown /api/* routes
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Clean JSON error handler for malformed payloads or unexpected server errors
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      next(err);
      return;
    }
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    res.status(500).json({ error: 'Internal authentication server error.' });
  });

  return app;
}

// Default export for Vercel Serverless Function (/api)
const app = createAuthApp();
export default app;
