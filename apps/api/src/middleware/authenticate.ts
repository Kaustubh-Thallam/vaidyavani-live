import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, type TokenPayload } from './auth-utils.js';

// Extend Express Request
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: TokenPayload;
      authViaBearer?: boolean;
    }
  }
}

/**
 * Authenticate requests using httpOnly access_token cookie OR Bearer Authorization header
 * (used safely by standalone mobile WebView APK clients where file:// drops cookies).
 */
export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const cookieToken = req.cookies?.access_token as string | undefined;
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const token = cookieToken || bearerToken;

  if (!token) {
    res.status(401).json({
      error: { code: 'UNAUTHENTICATED', message: 'Access token required. Please sign in.' },
    });
    return;
  }

  try {
    req.user = verifyAccessToken(token);
    req.authViaBearer = !cookieToken && Boolean(bearerToken);
    next();
  } catch {
    res.status(401).json({
      error: { code: 'TOKEN_EXPIRED', message: 'Access token expired or invalid. Please refresh.' },
    });
  }
}
