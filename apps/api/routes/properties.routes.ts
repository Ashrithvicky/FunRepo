import type { Response, Router } from 'express';
import { db, logAudit } from '../db.ts';
import { authenticateToken, requireRole, type AuthRequest } from '../auth.ts';
import {
  getAdminProperties,
  getPropertySharingRents,
  getPropertySummary,
  getSuperadminProperties,
  getTenantProperties,
  hasProperty,
} from '../queries.ts';
import {
  createProperty,
  PropertyWriteError,
  setPropertyStatus,
  updateProperty,
  upsertSharingRents,
} from '../properties.ts';
import { propertyWriteSchema, sharingRatesSchema } from '../http/schemas.ts';

export function registerPropertyRoutes(api: Router): void {
  api.get('/properties', authenticateToken, (req: AuthRequest, res: Response) => {
    let list: Array<Record<string, unknown>>;
    if (req.user!.role === 'superadmin') {
      list = getSuperadminProperties(db);
    } else if (req.user!.role === 'admin') {
      list = getAdminProperties(db, req.user!.id);
    } else {
      list = getTenantProperties(db, req.user!.id);
    }

    const enriched = list.map((p) => ({
      ...p,
      sharing_rents: getPropertySharingRents(db, Number(p.id)),
    }));
    res.json(enriched);
  });

  api.post('/properties', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const parsedBody = propertyWriteSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Enter valid property details' });
      return;
    }
    const property = parsedBody.data;

    try {
      const id = createProperty(db, property, property.adminId ?? null);
      logAudit(req.user!.id, 'CREATE_PROPERTY', `Property: ${property.name}`, req.ip);
      res.status(201).json({ id, message: 'Property created successfully' });
    } catch (error) {
      if (error instanceof PropertyWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error('Property creation failed:', error);
      res.status(500).json({ error: 'Unable to create property' });
    }
  });

  api.put('/properties/:id', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.id);
    if (!hasProperty(db, propertyId)) {
      res.status(404).json({ error: 'Property not found' });
      return;
    }

    const parsedBody = propertyWriteSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Enter valid property details' });
      return;
    }
    const property = parsedBody.data;

    const hasAdminField = Object.prototype.hasOwnProperty.call(req.body, 'adminId');
    try {
      updateProperty(db, propertyId, property, hasAdminField ? { adminId: property.adminId ?? null } : undefined);
    } catch (error) {
      if (error instanceof PropertyWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }
    logAudit(req.user!.id, 'UPDATE_PROPERTY', `Updated property ID ${propertyId}`, req.ip);
    res.json({ message: 'Property updated successfully' });
  });

  api.post('/properties/:id/archive', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.id);
    const existing = getPropertySummary(db, propertyId);
    if (!existing) {
      res.status(404).json({ error: 'Property not found' });
      return;
    }

    setPropertyStatus(db, propertyId, 'archived');
    logAudit(req.user!.id, 'ARCHIVE_PROPERTY', `Archived ${existing.name}`, req.ip);
    res.json({ message: `${existing.name} archived successfully` });
  });

  api.post('/properties/:id/restore', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.id);
    const existing = getPropertySummary(db, propertyId);
    if (!existing) {
      res.status(404).json({ error: 'Property not found' });
      return;
    }

    setPropertyStatus(db, propertyId, 'active');
    logAudit(req.user!.id, 'RESTORE_PROPERTY', `Restored ${existing.name}`, req.ip);
    res.json({ message: `${existing.name} restored successfully` });
  });

  api.get('/superadmin/properties/:id/sharing-rents', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.id);
    if (!hasProperty(db, propertyId)) {
      res.status(404).json({ error: 'Property not found' });
      return;
    }
    res.json(getPropertySharingRents(db, propertyId));
  });

  api.put('/superadmin/properties/:id/sharing-rents', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.id);
    const existing = getPropertySummary(db, propertyId);
    if (!existing) {
      res.status(404).json({ error: 'Property not found' });
      return;
    }

    const parsedBody = sharingRatesSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Each sharing type must have a unique capacity (1-12) and non-negative rent amount.' });
      return;
    }

    upsertSharingRents(db, propertyId, parsedBody.data.rates);

    logAudit(req.user!.id, 'UPDATE_SHARING_RENTS', `Updated sharing-type rents for ${existing.name}`, req.ip);
    res.json({
      sharing_rents: getPropertySharingRents(db, propertyId),
      message: `Sharing-type rents updated for ${existing.name}`,
    });
  });
}
