import type { Response, Router } from 'express';
import { z } from 'zod';
import { db, logAudit } from '../db.ts';
import { authenticateToken, requireRole, type AuthRequest } from '../auth.ts';
import { createDeletionRequest, getDeletionReviewQueue, getOwnDeletionRequests, reviewDeletionRequest } from '../deletionRequests.ts';

const requestSchema = z.strictObject({ reason: z.string().trim().max(1000).optional().default('') });
const reviewSchema = z.strictObject({
  decision: z.enum(['approve', 'reject']),
  note: z.string().trim().max(1000).optional().default(''),
});

export function registerDeletionRoutes(api: Router): void {
  api.post('/auth/deletion-requests', authenticateToken, requireRole('tenant', 'admin'), (req: AuthRequest, res: Response) => {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Reason must be at most 1000 characters' });
      return;
    }
    const id = createDeletionRequest(db, req.user!.id, parsed.data.reason);
    if (id === null) {
      res.status(409).json({ error: 'You already have a pending account-deletion request' });
      return;
    }
    logAudit(req.user!.id, 'REQUEST_ACCOUNT_DELETION', `Request ID ${id}`, req.ip);
    res.status(201).json({ id, message: 'Request submitted for review. No account data has been deleted.' });
  });

  api.get('/auth/deletion-requests', authenticateToken, requireRole('tenant', 'admin'), (req: AuthRequest, res: Response) => {
    res.json(getOwnDeletionRequests(db, req.user!.id));
  });

  api.get('/superadmin/deletion-requests', authenticateToken, requireRole('superadmin'), (_req: AuthRequest, res: Response) => {
    res.json(getDeletionReviewQueue(db));
  });

  api.put('/superadmin/deletion-requests/:id/review', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid decision and note of at most 1000 characters' });
      return;
    }
    const id = Number(req.params.id);
    const result = reviewDeletionRequest(db, id, req.user!.id, parsed.data.decision, parsed.data.note);
    if (result === 'not_found') {
      res.status(404).json({ error: 'Account-deletion request not found' });
      return;
    }
    if (result === 'already_reviewed') {
      res.status(409).json({ error: 'Account-deletion request has already been reviewed' });
      return;
    }
    logAudit(req.user!.id, 'REVIEW_ACCOUNT_DELETION', `Request ID ${id}: ${parsed.data.decision}`, req.ip);
    res.json({ message: 'Decision recorded. No account data has been deleted.' });
  });
}
