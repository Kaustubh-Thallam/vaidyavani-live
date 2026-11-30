import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, type TokenPayload } from './auth-utils.js';

// Extend Express Request
declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

/**
 * Authenticate requests using httpOnly access_token cookie.
 * Returns 401 if no token or invalid/expired token.
 */
export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const token = req.cookies?.access_token;
  if (!token) {
    res.status(401).json({
      error: { code: 'UNAUTHENTICATED', message: 'Access token required. Please sign in.' },
    });
    return;
  }

  try {
    req.user = verifyAccessToken(token);
    next();
  } catch (err) {
    res.status(401).json({
      error: { code: 'TOKEN_EXPIRED', message: 'Access token expired or invalid. Please refresh.' },
    });
  }
}

