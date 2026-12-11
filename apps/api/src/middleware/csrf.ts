import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { shouldUseSecureCookies } from '../config/env.js';

const CSRF_COOKIE_NAME = 'csrf_token';
const CSRF_HEADER_NAME = 'x-csrf-token';

/**
 * Double-submit CSRF protection.
 * On GET /api/v1/auth/csrf: set a csrf_token cookie and return the token.
 * On state-changing methods (POST, PUT, PATCH, DELETE): verify the
 * X-CSRF-Token header matches the csrf_token cookie.
 */
export function csrfProtection(req: Request, res: Response, next: NextFunction): void {
  // Skip CSRF for safe methods
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }

  // Stateless Authorization: Bearer requests (e.g. mobile APK WebView) cannot be triggered by cross-site cookie CSRF
  if (req.authViaBearer) {
    next();
    return;
  }

  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const headerToken = req.headers[CSRF_HEADER_NAME] as string | undefined;

  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    res.status(403).json({
      error: { code: 'CSRF_INVALID', message: 'CSRF token mismatch. Refresh the page and try again.' },
    });
    return;
  }

  next();
}

/**
 * Generate a new CSRF token and set it as a cookie.
 */
export function generateCsrfToken(req: Request, res: Response): void {
  const token = crypto.randomBytes(32).toString('hex');
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false, // JS must read this to set the header
    secure: shouldUseSecureCookies(),
    sameSite: 'strict',
    maxAge: 24 * 60 * 60 * 1000, // 24h
    path: '/',
  });
  res.json({ csrfToken: token });
}

