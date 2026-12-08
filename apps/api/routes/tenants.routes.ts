import type { Response, Router } from 'express';
import { randomBytes } from 'node:crypto';
import { db, logAudit } from '../db.ts';
import {
  authenticateToken,
  hasAdminPermission,
  hashPassword,
  requireRole,
  verifyPropertyAccess,
  type AuthRequest,
} from '../auth.ts';
import { getPropertyTenants, getTenantPasswordResetTarget, getTenantRecord } from '../queries.ts';
import { currentPeriod, today } from '../clock.ts';
import { resetTenantUserPassword } from '../users.ts';
import {
  checkoutTenantRecord,
  createTenantRecord,
  restoreTenantRecord,
  TenantCreationError,
  TenantWriteError,
  updateTenantDetails,
} from '../tenants.ts';
import { checkoutRequestSchema, tenantCreateSchema, tenantUpdateSchema } from '../http/schemas.ts';
import { auditSupportAccess, staffOnly } from '../http/middleware.ts';
import { buildPage, resolvePageRequest } from '../http/pagination.ts';
import { config } from '../config.ts';

export function registerTenantRoutes(api: Router): void {
  api.get('/properties/:propertyId/tenants', authenticateToken, staffOnly, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
    const status =
      req.query.status === 'active' || req.query.status === 'checkedout'
        ? req.query.status
        : undefined;
    if (req.query.q !== undefined && typeof req.query.q !== 'string') {
      res.status(400).json({ error: 'q must be a single string' });
      return;
    }
    const search = (req.query.q || '').trim().toLowerCase();
    auditSupportAccess(req, 'SUPPORT_VIEW_TENANTS', `Property ID ${propertyId}`);
    const scope = ['tenants', String(propertyId), status ?? '', search];
    const resolved = resolvePageRequest(req.query, config.JWT_SECRET, scope);
    if ('error' in resolved) {
      res.status(400).json({ error: resolved.error });
      return;
    }
    if (resolved.paginated) {
      const rows = getPropertyTenants(db, propertyId, status, currentPeriod(), { ...resolved.request, search });
      res.json(buildPage(rows, resolved.request, config.JWT_SECRET, scope));
      return;
    }

    let tenants = getPropertyTenants(
      db,
      propertyId,
      status,
      currentPeriod(),
    );

    if (search) {
      tenants = tenants.filter(
        (t) =>
          t.name.toLowerCase().includes(search) ||
          t.phone.toLowerCase().includes(search) ||
          t.room_number.toLowerCase().includes(search) ||
          (t.email && t.email.toLowerCase().includes(search)) ||
          (t.id_detail && t.id_detail.toLowerCase().includes(search))
      );
    }

    res.json(tenants);
  });

  api.post('/properties/:propertyId/tenants', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId, { write: true })) {
      res.status(403).json({ error: 'Access denied or property is archived' });
      return;
    }

    const parsedBody = tenantCreateSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Name, phone, room, bed, rent and joined date are required' });
      return;
    }

    try {
      const tenant = parsedBody.data;
      const needsAccount = tenant.createPortalAccount || Boolean(tenant.email);
      const temporaryPassword = needsAccount ? randomBytes(9).toString('base64url') : undefined;
      const created = createTenantRecord(db, {
        ...tenant,
        propertyId,
        passwordHash: temporaryPassword ? hashPassword(temporaryPassword) : undefined,
      });

      logAudit(req.user!.id, 'ADD_TENANT', `Tenant ${tenant.name} assigned to Bed ${created.bedNumber}`, req.ip);
      res.status(201).json({
        id: created.tenantId,
        message: 'Tenant added and assigned successfully',
        ...(created.accountCreated && temporaryPassword ? { temporaryPassword } : {}),
      });
    } catch (error) {
      if (error instanceof TenantCreationError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }

      console.error('Tenant creation failed:', error);
      res.status(500).json({ error: 'Unable to add tenant' });
    }
  });

  api.put('/tenants/:id', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
    const tenantId = Number(req.params.id);
    const tenant = getTenantRecord(db, tenantId);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found' });
      return;
    }

    if (!verifyPropertyAccess(req, tenant.property_id, { write: true })) {
      res.status(403).json({ error: 'Access denied or property is archived' });
      return;
    }

    const parsedBody = tenantUpdateSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Invalid tenant details' });
      return;
    }
    const tenantDetails = parsedBody.data;

    const changesRentOrDeposit =
      Number(tenant.rent) !== tenantDetails.rent || Number(tenant.deposit ?? 0) !== tenantDetails.deposit;
    if (changesRentOrDeposit && !hasAdminPermission(req.user, 'canEditRentDeposit')) {
      res.status(403).json({ error: 'Your account is not permitted to edit rent or deposit. Contact your Super Admin.' });
      return;
    }

    updateTenantDetails(db, tenantId, tenantDetails);

    logAudit(req.user!.id, 'UPDATE_TENANT', `Tenant ID ${tenantId} updated`, req.ip);
    res.json({ message: 'Tenant updated successfully' });
  });

  api.post('/tenants/:id/reset-password', authenticateToken, staffOnly, (req: AuthRequest, res: Response) => {
    const tenantId = Number(req.params.id);
    const tenant = getTenantPasswordResetTarget(db, tenantId);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found' });
      return;
    }
    if (!verifyPropertyAccess(req, tenant.property_id, { write: true })) {
      res.status(403).json({ error: 'Access denied or property is archived' });
      return;
    }
    if (!tenant.user_id) {
      res.status(400).json({ error: 'This tenant has no portal account to reset' });
      return;
    }

    const temporaryPassword = randomBytes(9).toString('base64url');
    resetTenantUserPassword(db, tenant.user_id, hashPassword(temporaryPassword));
    logAudit(req.user!.id, 'RESET_TENANT_PASSWORD', `Tenant ID ${tenantId}`, req.ip);
    res.json({ temporaryPassword, message: `Password reset for ${tenant.name}. Share the temporary password securely.` });
  });

  api.post('/tenants/:id/checkout', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
    const tenantId = Number(req.params.id);
    const tenant = getTenantRecord(db, tenantId);
    if (!tenant || tenant.status !== 'active') {
      res.status(404).json({ error: 'Active tenant not found' });
      return;
    }

    if (!verifyPropertyAccess(req, tenant.property_id, { write: true })) {
      res.status(403).json({ error: 'Access denied or property is archived' });
      return;
    }

    const parsedBody = checkoutRequestSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'checkoutDate must be a valid YYYY-MM-DD date' });
      return;
    }

    const checkoutDate = parsedBody.data.checkoutDate ?? today();
    try {
      const tenantName = checkoutTenantRecord(db, tenantId, checkoutDate);
      logAudit(req.user!.id, 'CHECKOUT_TENANT', `Checked out ${tenantName}`, req.ip);
      res.json({ message: 'Tenant checked out and bed freed successfully' });
    } catch (error) {
      if (error instanceof TenantWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }
  });

  api.post('/tenants/:id/restore', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
    const tenantId = Number(req.params.id);
    const tenant = getTenantRecord(db, tenantId);
    if (!tenant || tenant.status !== 'checkedout') {
      res.status(404).json({ error: 'Checked out tenant not found' });
      return;
    }

    if (!verifyPropertyAccess(req, tenant.property_id, { write: true })) {
      res.status(403).json({ error: 'Access denied or property is archived' });
      return;
    }

    try {
      const tenantName = restoreTenantRecord(db, tenantId);
      logAudit(req.user!.id, 'RESTORE_TENANT', `Restored ${tenantName}`, req.ip);
      res.json({ message: 'Tenant restored successfully' });
    } catch (error) {
      if (error instanceof TenantWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }
  });
}
