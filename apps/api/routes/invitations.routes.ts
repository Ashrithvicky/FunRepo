import { randomBytes } from 'node:crypto';
import type { Response, Router } from 'express';
import { db, logAudit } from '../db.ts';
import { authenticateToken, verifyPropertyAccess, type AuthRequest } from '../auth.ts';
import { requireExistingPropertyWrite, staffOnly } from '../http/middleware.ts';
import { createInvitation, listInvitations, revokeInvitation } from '../invitations.ts';

export function registerInvitationRoutes(api: Router): void {
  api.post('/properties/:propertyId/tenant-invitations', authenticateToken, staffOnly, requireExistingPropertyWrite, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    const code = randomBytes(32).toString('base64url');
    const invitation = createInvitation(db, propertyId, req.user!.id, code);
    if (!invitation) {
      res.status(403).json({ error: 'Property is archived' });
      return;
    }
    logAudit(req.user!.id, 'CREATE_TENANT_INVITATION', `Property ID ${propertyId}, invitation ID ${invitation.id}`, req.ip);
    res.set('Cache-Control', 'no-store').status(201).json({ ...invitation, code });
  });

  api.get('/properties/:propertyId/tenant-invitations', authenticateToken, staffOnly, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId)) {
      res.status(403).json({ error: 'Access denied to this property' });
      return;
    }
    res.json(listInvitations(db, propertyId));
  });

  api.delete('/properties/:propertyId/tenant-invitations/:id', authenticateToken, staffOnly, requireExistingPropertyWrite, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    const id = Number(req.params.id);
    const result = revokeInvitation(db, propertyId, id);
    if (result === 'not_found') {
      res.status(404).json({ error: 'Invitation not found' });
      return;
    }
    if (result === 'already_revoked') {
      res.status(409).json({ error: 'Invitation has already been revoked' });
      return;
    }
    logAudit(req.user!.id, 'REVOKE_TENANT_INVITATION', `Property ID ${propertyId}, invitation ID ${id}`, req.ip);
    res.json({ message: 'Invitation revoked' });
  });
}
