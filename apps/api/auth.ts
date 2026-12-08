import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { db } from './db.ts';
import { config } from './config.ts';
import {
  getAdminPropertyAccess,
  getAdminPropertyIds,
  getAllPropertyIds,
  getTenantIdentityForUser,
  getTenantPropertyAccess,
  getTokenUser,
} from './queries.ts';

const JWT_SECRET = config.JWT_SECRET;
export const ACCESS_TOKEN_TTL_SECONDS = config.ACCESS_TOKEN_MINUTES * 60;

export interface AdminPermissions {
  canEditRentDeposit: boolean;
  canDeleteRecords: boolean;
  canExportBackup: boolean;
}

export const DEFAULT_ADMIN_PERMISSIONS: AdminPermissions = {
  canEditRentDeposit: true,
  canDeleteRecords: true,
  canExportBackup: true,
};

export function parseAdminPermissions(raw?: string | null): AdminPermissions {
  if (!raw) return { ...DEFAULT_ADMIN_PERMISSIONS };
  try {
    const parsed = JSON.parse(raw);
    return {
      canEditRentDeposit: parsed.canEditRentDeposit !== false,
      canDeleteRecords: parsed.canDeleteRecords !== false,
      canExportBackup: parsed.canExportBackup !== false,
    };
  } catch {
    return { ...DEFAULT_ADMIN_PERMISSIONS };
  }
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: 'superadmin' | 'admin' | 'tenant';
  phone?: string;
  tenantId?: number;
  propertyIds?: number[];
  tokenVersion?: number;
  permissions?: AdminPermissions;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

export function hashPassword(plainText: string): string {
  const salt = bcrypt.genSaltSync(10);
  return bcrypt.hashSync(plainText, salt);
}

export function comparePassword(plainText: string, hashed: string): boolean {
  return bcrypt.compareSync(plainText, hashed);
}

export function generateToken(user: AuthUser): string {
  return jwt.sign(
    {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      tenantId: user.tenantId,
      propertyIds: user.propertyIds,
      tokenVersion: user.tokenVersion ?? 1,
    },
    JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_TTL_SECONDS }
  );
}

export interface SessionSubject {
  id: number;
  name: string;
  email: string;
  role: AuthUser['role'];
  permissions: string | null;
}

export type SessionBuildResult =
  | { ok: true; token: string; tenantId?: number; propertyIds: number[]; permissions?: AdminPermissions }
  | { ok: false; reason: 'stay_ended' };

/** Builds the access token and scope for a user; shared by sign-in and refresh. */
export function buildSessionToken(user: SessionSubject, tokenVersion: number): SessionBuildResult {
  const permissions: AdminPermissions | undefined =
    user.role === 'superadmin'
      ? { ...DEFAULT_ADMIN_PERMISSIONS }
      : user.role === 'admin'
      ? parseAdminPermissions(user.permissions)
      : undefined;

  let tenantId: number | undefined;
  let propertyIds: number[] = [];
  if (user.role === 'tenant') {
    const tenantRow = getTenantIdentityForUser(db, user.id);
    if (!tenantRow) return { ok: false, reason: 'stay_ended' };
    tenantId = tenantRow.id;
    propertyIds = [tenantRow.property_id];
  } else if (user.role === 'admin') {
    propertyIds = getAdminPropertyIds(db, user.id);
  } else if (user.role === 'superadmin') {
    propertyIds = getAllPropertyIds(db);
  }

  const token = generateToken({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    tenantId,
    propertyIds,
    tokenVersion,
    permissions,
  });
  return { ok: true, token, tenantId, propertyIds, permissions };
}

export function authenticateToken(req: AuthRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    res.status(401).json({ error: 'Access token required' });
    return;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as AuthUser;
    const dbUser = getTokenUser(db, decoded.id);

    if (!dbUser || dbUser.is_active === 0) {
      res.status(403).json({ error: 'Your account has been deactivated. Contact your Super Admin.' });
      return;
    }

    if ((decoded.tokenVersion ?? 1) !== (dbUser.token_version ?? 1)) {
      res.status(401).json({ error: 'Session expired or access reset. Please sign in again.' });
      return;
    }

    // Tenant scope always comes from the current active stay, never from the token.
    let tenantScope: { tenantId?: number; propertyIds?: number[] } = {};
    if (dbUser.role === 'tenant') {
      const stay = getTenantIdentityForUser(db, dbUser.id);
      if (!stay) {
        res.status(403).json({ error: 'Your stay has ended. Please contact your property admin.' });
        return;
      }
      tenantScope = { tenantId: stay.id, propertyIds: [stay.property_id] };
    }

    req.user = {
      ...decoded,
      role: dbUser.role,
      tokenVersion: dbUser.token_version,
      ...tenantScope,
      permissions:
        dbUser.role === 'superadmin'
          ? { ...DEFAULT_ADMIN_PERMISSIONS }
          : dbUser.role === 'admin'
          ? parseAdminPermissions(dbUser.permissions)
          : undefined,
    };
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      res.status(401).json({ error: 'Access token expired', code: 'token_expired' });
      return;
    }
    res.status(403).json({ error: 'Invalid or expired token' });
  }
}

export function requireRole(...roles: Array<'superadmin' | 'admin' | 'tenant'>) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this resource' });
      return;
    }
    next();
  };
}

export function hasAdminPermission(
  user: AuthUser | undefined,
  permission: keyof AdminPermissions
): boolean {
  if (!user) return false;
  if (user.role === 'superadmin') return true;
  if (user.role === 'admin') {
    return (user.permissions ?? DEFAULT_ADMIN_PERMISSIONS)[permission];
  }
  return false;
}

export function requireAdminPermission(permission: keyof AdminPermissions, action: string) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!hasAdminPermission(req.user, permission)) {
      res.status(403).json({ error: `Your account is not permitted to ${action}. Contact your Super Admin.` });
      return;
    }
    next();
  };
}

export function verifyPropertyAccess(
  req: AuthRequest,
  propertyId: number,
  options: { write?: boolean } = {}
): boolean {
  if (!req.user) return false;
  if (req.user.role === 'superadmin') return true;
  if (req.user.role === 'admin') {
    const row = getAdminPropertyAccess(db, propertyId, req.user.id);
    if (!row) return false;
    if (options.write && row.status === 'archived') return false;
    return true;
  }
  if (req.user.role === 'tenant') {
    const row = getTenantPropertyAccess(db, req.user.tenantId ?? -1, req.user.id);
    if (!row || row.property_id !== propertyId) return false;
    if (options.write && row.status === 'archived') return false;
    return true;
  }
  return false;
}
