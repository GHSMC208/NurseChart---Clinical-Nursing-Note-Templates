import type { AdminUserSession } from '../components/AdminLoginModal';

export interface LoginResult {
  ok: true;
  token: string;
  user: AdminUserSession;
}

export interface LoginErrorResult {
  ok: false;
  error: string;
}

export async function loginAdmin(
  username: string,
  password: string
): Promise<LoginResult | LoginErrorResult> {
  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        username: username.trim(),
        password,
      }),
    });

    const contentType = response.headers.get('content-type') || '';
    const isJson = contentType.includes('application/json');
    const data = isJson ? await response.json().catch(() => null) : null;

    if (response.ok && data && typeof data.token === 'string' && data.user) {
      return {
        ok: true,
        token: data.token,
        user: data.user as AdminUserSession,
      };
    }

    if (data && typeof data.error === 'string' && data.error.trim().length > 0) {
      return { ok: false, error: data.error };
    }

    if (response.status === 404 || !isJson) {
      return {
        ok: false,
        error:
          'Authentication API endpoint (/api/auth/login) is unavailable. Please verify your Vercel serverless deployment configuration.',
      };
    }

    if (response.status === 401) {
      return {
        ok: false,
        error: 'Invalid username or password. Please check your credentials and try again.',
      };
    }

    if (response.status === 429) {
      return {
        ok: false,
        error: 'Too many failed login attempts. Please wait 15 minutes before trying again.',
      };
    }

    if (response.status >= 500) {
      return {
        ok: false,
        error: 'Authentication server encountered an error. Please check your server logs and try again.',
      };
    }

    return {
      ok: false,
      error: 'Sign in failed. Please verify your credentials and try again.',
    };
  } catch {
    return {
      ok: false,
      error: 'Unable to reach the authentication server. Please check your network connection and try again.',
    };
  }
}
