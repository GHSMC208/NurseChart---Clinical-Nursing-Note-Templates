import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8-hour shift session

// Ephemeral HMAC key if SESSION_SECRET is not provided in environment
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// Default Ward 208 admin credentials (salted scrypt hash; overridden if ADMIN_USERNAME / ADMIN_PASSWORD are set in env)
const DEFAULT_ADMIN_USERNAME = 'w208';
const DEFAULT_PASSWORD_SALT = 'e690194f6974788714db2b8557831b1d';
const DEFAULT_PASSWORD_HASH =
  '2ccd28e91335f0fba651d451e0137676bd33f17855158302fe0f8ff670119dbaf91319d0b7a63870230cdb13e4d0de1468e2272f43e7bfe53b575486d872ab3d';

interface AdminSession {
  sessionId: string;
  username: string;
  role: 'admin';
  issuedAt: number;
  expiresAt: number;
}

interface AuditEntry {
  id: string;
  timestamp: string;
  username: string;
  action: string;
  detail: string;
}

const activeSessions = new Map<string, AdminSession>();
const auditLog: AuditEntry[] = [];

// Sliding-window rate limiter per IP for login attempts
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 10;
const loginAttempts = new Map<string, number[]>();

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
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

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyAdminCredentials(username: string, password: string): boolean {
  const expectedUsername = (process.env.ADMIN_USERNAME || '').trim() || DEFAULT_ADMIN_USERNAME;
  const usernameOk = timingSafeStringEqual(username.trim().toLowerCase(), expectedUsername.toLowerCase());

  const envPassword = (process.env.ADMIN_PASSWORD || '').trim();
  let passwordOk = false;

  if (envPassword.length > 0) {
    passwordOk = timingSafeStringEqual(password, envPassword);
  } else {
    const derived = crypto.scryptSync(password, DEFAULT_PASSWORD_SALT, 64);
    const expected = Buffer.from(DEFAULT_PASSWORD_HASH, 'hex');
    passwordOk = derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  }

  return usernameOk && passwordOk;
}

function signToken(sessionId: string): string {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(sessionId).digest('hex');
  return `${sessionId}.${sig}`;
}

function verifyBearerToken(authHeader: string | undefined): AdminSession | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const rawToken = authHeader.slice('Bearer '.length).trim();
  const parts = rawToken.split('.');
  if (parts.length !== 2) return null;
  const [sessionId, providedSig] = parts;
  if (!sessionId || !providedSig) return null;

  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(sessionId).digest('hex');
  if (!timingSafeStringEqual(providedSig, expectedSig)) return null;

  const session = activeSessions.get(sessionId);
  if (!session) return null;

  if (Date.now() > session.expiresAt) {
    activeSessions.delete(sessionId);
    return null;
  }

  return session;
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

interface AuthedRequest extends Request {
  adminSession?: AdminSession;
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const session = verifyBearerToken(req.headers.authorization);
  if (!session) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  req.adminSession = session;
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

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

    if (!verifyAdminCredentials(username, password)) {
      recordFailedAttempt(ip);
      res.status(401).json({ error: 'Invalid admin username or password.' });
      return;
    }

    clearFailedAttempts(ip);

    const sessionId = crypto.randomBytes(24).toString('hex');
    const now = Date.now();
    const canonicalUsername = (process.env.ADMIN_USERNAME || '').trim() || DEFAULT_ADMIN_USERNAME;

    const session: AdminSession = {
      sessionId,
      username: canonicalUsername,
      role: 'admin',
      issuedAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };

    activeSessions.set(sessionId, session);
    appendAudit(canonicalUsername, 'Admin Sign In', 'Authenticated Ward Admin session started');

    const token = signToken(sessionId);
    res.json({
      token,
      user: {
        username: session.username,
        role: session.role,
        issuedAt: session.issuedAt,
        expiresAt: session.expiresAt,
      },
    });
  });

  // Auth: Verify current session
  app.get('/api/auth/session', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.headers.authorization);
    if (!session) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({
      authenticated: true,
      user: {
        username: session.username,
        role: session.role,
        issuedAt: session.issuedAt,
        expiresAt: session.expiresAt,
      },
    });
  });

  // Auth: Logout
  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const session = verifyBearerToken(req.headers.authorization);
    if (session) {
      activeSessions.delete(session.sessionId);
      appendAudit(session.username, 'Admin Sign Out', 'Ended Ward Admin session');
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

    const entry = appendAudit(req.adminSession!.username, action, detail);
    res.status(201).json({ entry });
  });

  // Mount Vite middleware in development or serve static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NurseChart server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
