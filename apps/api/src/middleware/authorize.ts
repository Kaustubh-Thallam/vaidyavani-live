import type { Request, Response, NextFunction } from 'express';
import type { Role } from '@vaidyavani/shared';

/**
 * Returns middleware that checks req.user.role against allowed roles.
 * Must be used after authenticate middleware.
 */
export function authorize(...allowedRoles: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        error: { code: 'UNAUTHENTICATED', message: 'Authentication required.' },
      });
      return;
    }

    if (!allowedRoles.includes(req.user.role as Role)) {
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: `Role '${req.user.role}' is not authorized for this action.`,
          details: { requiredRoles: allowedRoles },
        },
      });
      return;
    }

    next();
  };
}

