import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { db, logAudit } from '../db.ts';
import { requireRole, verifyPropertyAccess, type AuthRequest } from '../auth.ts';
import { hasProperty } from '../queries.ts';
import { billingPeriodSchema } from './schemas.ts';

const positiveIdPattern = /^[1-9]\d{0,14}$/;

// Router-level params: app.param does not apply to routers, so this runs on the shared api Router.
export function registerIdParamValidation(api: Router): void {
  for (const paramName of ['id', 'propertyId']) {
    api.param(paramName, (_req, res, next, value) => {
      if (!positiveIdPattern.test(String(value))) {
        res.status(400).json({ error: 'Invalid identifier' });
        return;
      }
      next();
    });
  }
}

export const validatePeriodQuery = (req: Request, res: Response, next: () => void) => {
  const period = req.query.period;
  if (period !== undefined && period !== '' && !(typeof period === 'string' && billingPeriodSchema.safeParse(period).success)) {
    res.status(400).json({ error: 'period must use YYYY-MM format' });
    return;
  }
  next();
};

export const staffOnly = requireRole('superadmin', 'admin');

export function requireExistingPropertyWrite(req: AuthRequest, res: Response, next: NextFunction): void {
  const propertyId = Number(req.params.propertyId);
  if (!verifyPropertyAccess(req, propertyId, { write: true })) {
    res.status(403).json({ error: 'Access denied or property is archived' });
    return;
  }
  if (!hasProperty(db, propertyId)) {
    res.status(404).json({ error: 'Property not found' });
    return;
  }
  next();
}

// Superadmin access to tenant-level data is allowed for support but must leave a trail.
export function auditSupportAccess(req: AuthRequest, action: string, details: string) {
  if (req.user!.role === 'superadmin') logAudit(req.user!.id, action, details, req.ip);
}

// Express 4 does not catch rejected promises from async handlers.
export function asyncHandler(
  handler: (req: any, res: Response, next: NextFunction) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}

// Kept in a db-free module so it can be unit tested without node:sqlite.
export { errorHandler, notFoundHandler } from './errors.ts';
