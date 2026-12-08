import type { Response, Router } from 'express';
import { db, logAudit } from '../db.ts';
import {
  authenticateToken,
  hashPassword,
  parseAdminPermissions,
  requireRole,
  type AdminPermissions,
  type AuthRequest,
} from '../auth.ts';
import { getAdminAccount, getSuperadminAdminSignupRequests, getSuperadminAdmins } from '../queries.ts';
import { getAuditLogs, type AuditLogFilters } from '../audit.ts';
import { config } from '../config.ts';
import {
  decodeCursor,
  encodeCursor,
  MAX_PAGE_LIMIT,
  normalizeIsoTimestamp,
  parseLimit,
} from '../http/pagination.ts';
import {
  AdminWriteError,
  approveAdminSignupRequest,
  createAdmin,
  deleteAdmin,
  rejectAdminSignupRequest,
  resetAdminAccess,
  setAdminActive,
  updateAdmin,
} from '../admins.ts';
import {
  adminApprovalSchema,
  adminCreateSchema,
  adminRejectionSchema,
  adminResetAccessSchema,
  adminStatusSchema,
  adminUpdateSchema,
} from '../http/schemas.ts';

function normalizeAdminPermissions(permissions?: Partial<AdminPermissions>): AdminPermissions {
  return {
    canEditRentDeposit: permissions?.canEditRentDeposit !== false,
    canDeleteRecords: permissions?.canDeleteRecords !== false,
    canExportBackup: permissions?.canExportBackup !== false,
  };
}

export function registerSuperadminRoutes(api: Router): void {
  api.get('/superadmin/audit-logs', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const query = req.query;
    const limit = parseLimit(query.limit);
    if (limit === null) {
      res.status(400).json({ error: `limit must be an integer between 1 and ${MAX_PAGE_LIMIT}` });
      return;
    }

    const filters: AuditLogFilters = {};
    for (const key of ['action', 'userId', 'from', 'to'] as const) {
      if (query[key] !== undefined && (typeof query[key] !== 'string' || query[key] === '')) {
        res.status(400).json({ error: `${key} is invalid` });
        return;
      }
    }
    if (query.action !== undefined) filters.action = query.action as string;
    if (query.userId !== undefined) {
      if (!/^[1-9]\d{0,14}$/.test(query.userId as string)) {
        res.status(400).json({ error: 'userId is invalid' });
        return;
      }
      filters.userId = Number(query.userId);
    }
    for (const [key, endOfDay] of [['from', false], ['to', true]] as const) {
      const raw = query[key] as string | undefined;
      if (raw === undefined) continue;
      const normalized = normalizeIsoTimestamp(raw);
      if (!normalized) {
        res.status(400).json({ error: `${key} must be an ISO-8601 date or timestamp` });
        return;
      }
      filters[key] = endOfDay && !raw.includes('T') ? normalized.replace('T00:00:00.000Z', 'T23:59:59.999Z') : normalized;
    }

    const scope = JSON.stringify(['audit-logs', filters]);
    let beforeId: number | undefined;
    if (query.cursor !== undefined) {
      const position = typeof query.cursor === 'string' ? decodeCursor(config.JWT_SECRET, query.cursor, scope) : null;
      if (!position || position.length !== 1 || typeof position[0] !== 'number') {
        res.status(400).json({ error: 'Invalid cursor' });
        return;
      }
      beforeId = position[0];
    }

    const rows = getAuditLogs(db, filters, { limit, beforeId });
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? encodeCursor(config.JWT_SECRET, scope, [items[items.length - 1].id]) : null;

    logAudit(req.user!.id, 'VIEW_AUDIT_LOG', JSON.stringify(filters), req.ip);
    res.json({ items, nextCursor, hasMore });
  });

  api.get('/superadmin/admins', authenticateToken, requireRole('superadmin'), (_req: AuthRequest, res: Response) => {
    const admins = getSuperadminAdmins(db);

    res.json(
      admins.map((a) => ({
        id: a.id,
        name: a.name,
        email: a.email,
        phone: a.phone,
        is_active: a.is_active !== 0,
        permissions: parseAdminPermissions(a.permissions),
        assigned_property_id: a.assigned_property_id ?? null,
        assigned_property_name: a.assigned_property_name ?? null,
        assigned_property_status: a.assigned_property_status ?? null,
        created_at: a.created_at,
      }))
    );
  });

  api.post('/superadmin/admins', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const parsedBody = adminCreateSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Enter a valid admin name, email, password, phone, assignment, and permissions' });
      return;
    }
    const { name, email, phone, password, propertyId, permissions } = parsedBody.data;

    const normalizedEmail = email.toLowerCase();
    const permObj = normalizeAdminPermissions(permissions);
    const passwordHash = hashPassword(password);
    let adminId: number;
    try {
      adminId = createAdmin(db, {
        name,
        email: normalizedEmail,
        phone,
        passwordHash,
        propertyId: propertyId ?? null,
        permissions: permObj,
      });
    } catch (error) {
      if (error instanceof AdminWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }

    logAudit(req.user!.id, 'APPOINT_ADMIN', `Appointed admin ${normalizedEmail}`, req.ip);
    res.status(201).json({ id: adminId, message: 'Admin appointed successfully' });
  });

  api.put('/superadmin/admins/:id', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const adminId = Number(req.params.id);
    const existing = getAdminAccount(db, adminId);
    if (!existing) {
      res.status(404).json({ error: 'Admin account not found' });
      return;
    }

    const parsedBody = adminUpdateSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Enter valid admin name, phone, assignment, and permissions' });
      return;
    }
    const { name, phone, propertyId, permissions } = parsedBody.data;
    const hasAssignment = Object.prototype.hasOwnProperty.call(req.body, 'propertyId');
    const currentPerm = parseAdminPermissions(existing.permissions);
    const nextPerm = normalizeAdminPermissions({ ...currentPerm, ...permissions });

    try {
      updateAdmin(db, adminId, {
        name: name ?? existing.name,
        phone: phone ?? existing.phone,
        permissions: nextPerm,
        assignment: hasAssignment ? { propertyId: propertyId ?? null } : undefined,
      });
    } catch (error) {
      if (error instanceof AdminWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }

    logAudit(req.user!.id, 'UPDATE_ADMIN', `Updated admin ID ${adminId} assignment & permissions`, req.ip);
    res.json({ message: 'Admin assignment and permissions updated' });
  });

  api.post('/superadmin/admins/:id/status', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const adminId = Number(req.params.id);
    const existing = getAdminAccount(db, adminId);
    if (!existing) {
      res.status(404).json({ error: 'Admin account not found' });
      return;
    }

    const parsedBody = adminStatusSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'isActive must be a boolean' });
      return;
    }
    const { isActive } = parsedBody.data;
    try {
      setAdminActive(db, adminId, isActive);
    } catch (error) {
      if (error instanceof AdminWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }
    logAudit(req.user!.id, isActive ? 'ACTIVATE_ADMIN' : 'SUSPEND_ADMIN', `Admin ${existing.email}`, req.ip);
    res.json({
      message: isActive
        ? 'Admin account activated'
        : 'Admin suspended and removed from their Property Admin position',
    });
  });

  api.post('/superadmin/admins/:id/reset-access', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const adminId = Number(req.params.id);
    const existing = getAdminAccount(db, adminId);
    if (!existing) {
      res.status(404).json({ error: 'Admin account not found' });
      return;
    }

    const parsedBody = adminResetAccessSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Password must be empty or contain at least 6 characters' });
      return;
    }
    const newPassword = parsedBody.data.password ?? '';
    resetAdminAccess(db, adminId, newPassword ? hashPassword(newPassword) : null);

    logAudit(req.user!.id, 'RESET_ADMIN_ACCESS', `Reset access for ${existing.email}`, req.ip);
    res.json({
      message: newPassword
        ? 'Admin password updated and active sessions revoked without affecting tenant data.'
        : 'Admin sessions revoked cleanly without affecting tenant data.',
    });
  });

  api.delete('/superadmin/admins/:id', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const adminId = Number(req.params.id);
    const existing = getAdminAccount(db, adminId);
    if (!existing) {
      res.status(404).json({ error: 'Admin account not found' });
      return;
    }

    try {
      deleteAdmin(db, adminId);
    } catch (error) {
      if (error instanceof AdminWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }
    logAudit(req.user!.id, 'REMOVE_ADMIN', `Removed admin ${existing.email}`, req.ip);
    res.json({ message: 'Admin removed cleanly; all properties and tenant data remain intact.' });
  });

  api.get('/superadmin/admin-requests', authenticateToken, requireRole('superadmin'), (_req: AuthRequest, res: Response) => {
    res.json(getSuperadminAdminSignupRequests(db));
  });

  api.post('/superadmin/admin-requests/:id/approve', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const reqId = Number(req.params.id);
    const parsedBody = adminApprovalSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Enter a valid property assignment and permissions' });
      return;
    }
    const propertyId = parsedBody.data.propertyId ?? null;
    const permissions = normalizeAdminPermissions(parsedBody.data.permissions);
    let result: { id: number; name: string; email: string };
    try {
      result = approveAdminSignupRequest(db, reqId, { propertyId, permissions });
    } catch (error) {
      if (error instanceof AdminWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }
    logAudit(req.user!.id, 'APPROVE_ADMIN_REQUEST', `Approved ${result.email}`, req.ip);
    res.json({ id: result.id, message: `${result.name} approved as Admin` });
  });

  api.post('/superadmin/admin-requests/:id/reject', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const reqId = Number(req.params.id);
    const parsedBody = adminRejectionSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Reviewer note must be 1000 characters or fewer' });
      return;
    }
    let result: { email: string };
    try {
      result = rejectAdminSignupRequest(db, reqId, parsedBody.data.note || null);
    } catch (error) {
      if (error instanceof AdminWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }
    logAudit(req.user!.id, 'REJECT_ADMIN_REQUEST', `Rejected ${result.email}`, req.ip);
    res.json({ message: 'Admin signup request rejected' });
  });
}
