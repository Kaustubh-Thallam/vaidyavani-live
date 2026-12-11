import type { Request, Response, NextFunction } from 'express';
import { LoginSchema } from '@vaidyavani/shared';
import { User } from '../models/User.js';
import { Hospital } from '../models/Hospital.js';
import {
  comparePassword,
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  hashToken,
  compareToken,
} from '../middleware/auth-utils.js';
import { generateCsrfToken } from '../middleware/csrf.js';
import { writeAudit } from '../services/audit.js';
import { shouldUseSecureCookies } from '../config/env.js';
import { resolveHospitalFeatures } from '../utils/hospital-features.js';

function serializeAuthUser(user: any, hospital?: { settings?: any } | null) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    hospitalId: user.hospitalId.toString(),
    roomNumber: user.roomNumber,
    department: user.department,
    branchCode: user.branchCode || 'MAIN',
    hospitalFeatures: resolveHospitalFeatures(hospital?.settings),
  };
}

const getCookieOptsBase = () => ({
  httpOnly: true,
  secure: shouldUseSecureCookies(),
  sameSite: 'strict' as const,
  path: '/',
});

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { email, password } = LoginSchema.parse(req.body);

    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user || !user.active) {
      res.status(401).json({
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
      });
      return;
    }

    const valid = await comparePassword(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({
        error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
      });
      return;
    }

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    // Store hashed refresh token
    user.refreshTokenHash = await hashToken(refreshToken);
    user.lastLoginAt = new Date();
    await user.save();

    // Set httpOnly cookies
    const cookieBase = getCookieOptsBase();
    res.cookie('access_token', accessToken, {
      ...cookieBase,
      maxAge: 15 * 60 * 1000, // 15 min
    });
    res.cookie('refresh_token', refreshToken, {
      ...cookieBase,
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    // Audit login
    await writeAudit({
      actorId: user._id.toString(),
      role: user.role,
      action: 'LOGIN',
      entityType: 'User',
      entityId: user._id.toString(),
      ip: req.ip || req.socket.remoteAddress,
      hospitalId: user.hospitalId.toString(),
    });

    const hospital = await Hospital.findById(user.hospitalId).select('settings.features').lean();

    const payload: Record<string, unknown> = {
      user: serializeAuthUser(user, hospital),
    };
    if (req.path === '/mobile-login' || req.originalUrl.endsWith('/mobile-login')) {
      payload.accessToken = accessToken;
    }

    res.json(payload);
  } catch (err) {
    next(err);
  }
}

export const mobileLogin = login;

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.refresh_token;
    if (!token) {
      res.status(401).json({
        error: { code: 'NO_REFRESH_TOKEN', message: 'Refresh token required.' },
      });
      return;
    }

    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      res.status(401).json({
        error: { code: 'INVALID_REFRESH_TOKEN', message: 'Refresh token expired or invalid.' },
      });
      return;
    }

    const user = await User.findById(payload.userId);
    if (!user || !user.active || !user.refreshTokenHash) {
      res.status(401).json({
        error: { code: 'INVALID_REFRESH_TOKEN', message: 'User not found or inactive.' },
      });
      return;
    }

    const tokenMatch = await compareToken(token, user.refreshTokenHash);
    if (!tokenMatch) {
      // Possible token reuse attack — revoke all tokens
      user.refreshTokenHash = undefined;
      await user.save();
      res.status(401).json({
        error: { code: 'TOKEN_REUSE', message: 'Refresh token reuse detected. Please sign in again.' },
      });
      return;
    }

    // Rotate tokens
    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user);
    user.refreshTokenHash = await hashToken(newRefreshToken);
    await user.save();

    const cookieBase = getCookieOptsBase();
    res.cookie('access_token', newAccessToken, {
      ...cookieBase,
      maxAge: 15 * 60 * 1000,
    });
    res.cookie('refresh_token', newRefreshToken, {
      ...cookieBase,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    const hospital = await Hospital.findById(user.hospitalId).select('settings.features').lean();

    res.json({
      user: serializeAuthUser(user, hospital),
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (req.user) {
      const user = await User.findById(req.user.userId);
      if (user) {
        user.refreshTokenHash = undefined;
        await user.save();

        await writeAudit({
          actorId: user._id.toString(),
          role: user.role,
          action: 'LOGOUT',
          entityType: 'User',
          entityId: user._id.toString(),
          ip: req.ip || req.socket.remoteAddress,
          hospitalId: user.hospitalId.toString(),
        });
      }
    }

    res.clearCookie('access_token', { path: '/' });
    res.clearCookie('refresh_token', { path: '/' });
    res.clearCookie('csrf_token', { path: '/' });
    res.json({ message: 'Signed out successfully.' });
  } catch (err) {
    next(err);
  }
}

export async function me(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({
        error: { code: 'UNAUTHENTICATED', message: 'Not signed in.' },
      });
      return;
    }

    const user = await User.findById(req.user.userId).select('-passwordHash -refreshTokenHash');
    if (!user || !user.active) {
      res.status(401).json({
        error: { code: 'USER_NOT_FOUND', message: 'User not found or inactive.' },
      });
      return;
    }

    const hospital = await Hospital.findById(user.hospitalId).select('settings.features').lean();

    res.json({
      user: serializeAuthUser(user, hospital),
    });
  } catch (err) {
    next(err);
  }
}

export { generateCsrfToken as csrf };

