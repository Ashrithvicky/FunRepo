import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { db } from './db.ts';

const JWT_SECRET = process.env.JWT_SECRET || 'staydesk-secret-key-production-grade-2026';
const JWT_EXPIRES_IN = '7d';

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
    { expiresIn: JWT_EXPIRES_IN }
  );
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
    const dbUser = db
      .prepare('SELECT id, role, is_active, token_version, permissions FROM users WHERE id = ?')
      .get(decoded.id) as
      | { id: number; role: AuthUser['role']; is_active: number; token_version: number; permissions: string | null }
      | undefined;

    if (!dbUser || dbUser.is_active === 0) {
      res.status(403).json({ error: 'Your account has been deactivated. Contact your Super Admin.' });
      return;
    }

    if ((decoded.tokenVersion ?? 1) !== (dbUser.token_version ?? 1)) {
      res.status(401).json({ error: 'Session expired or access reset. Please sign in again.' });
      return;
    }

    req.user = {
      ...decoded,
      role: dbUser.role,
      tokenVersion: dbUser.token_version,
      permissions:
        dbUser.role === 'superadmin'
          ? { ...DEFAULT_ADMIN_PERMISSIONS }
          : dbUser.role === 'admin'
          ? parseAdminPermissions(dbUser.permissions)
          : undefined,
    };
    next();
  } catch {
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

export function verifyPropertyAccess(
  req: AuthRequest,
  propertyId: number,
  options: { write?: boolean } = {}
): boolean {
  if (!req.user) return false;
  if (req.user.role === 'superadmin') return true;
  if (req.user.role === 'admin') {
    const row = db
      .prepare('SELECT id, status FROM properties WHERE id = ? AND admin_id = ?')
      .get(propertyId, req.user.id) as { id: number; status?: string } | undefined;
    if (!row) return false;
    if (options.write && row.status === 'archived') return false;
    return true;
  }
  if (req.user.role === 'tenant') {
    const row = db
      .prepare(
        `SELECT t.property_id, p.status
         FROM tenants t
         JOIN properties p ON t.property_id = p.id
         WHERE t.id = ? AND t.user_id = ?`
      )
      .get(req.user.tenantId ?? -1, req.user.id) as { property_id: number; status?: string } | undefined;
    if (!row || row.property_id !== propertyId) return false;
    if (options.write && row.status === 'archived') return false;
    return true;
  }
  return false;
}
