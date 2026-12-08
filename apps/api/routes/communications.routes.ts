import type { Response, Router } from 'express';
import { db, logAudit } from '../db.ts';
import {
  authenticateToken,
  requireAdminPermission,
  requireRole,
  verifyPropertyAccess,
  type AuthRequest,
} from '../auth.ts';
import { getComplaintScope, getNoticeScope, getPropertyComplaints, getPropertyNotices, getPropertyStayRequests, getStayRequestScope, getStayRequestTenantUserId } from '../queries.ts';
import { createNotice, deleteNotice, reviewStayRequest, updateComplaintStatus } from '../operations.ts';
import { complaintStatusSchema, noticeCreateSchema, stayRequestReviewSchema } from '../http/schemas.ts';
import { auditSupportAccess, requireExistingPropertyWrite, staffOnly } from '../http/middleware.ts';
import { buildPage, resolvePageRequest } from '../http/pagination.ts';
import { config } from '../config.ts';
import { adapters } from '../adapters/shared.ts';

// Best effort: a notification failure must never change the review response.
function notifyStayRequestReviewed(requestId: number, decision: 'approve' | 'reject'): void {
  try {
    const userId = getStayRequestTenantUserId(db, requestId);
    if (userId === null) return;
    adapters.push
      .send({
        userId,
        title: decision === 'approve' ? 'Request approved' : 'Request rejected',
        body: 'Your stay request has been reviewed. Open the app to read the remark.',
        data: { path: '/requests' },
      })
      .catch(() => {});
  } catch {
    // Ignored by design.
  }
}

export function registerCommunicationRoutes(api: Router): void {
  api.get('/properties/:propertyId/stay-requests', authenticateToken, staffOnly, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
    auditSupportAccess(req, 'SUPPORT_VIEW_STAY_REQUESTS', `Property ID ${propertyId}`);
    res.json(getPropertyStayRequests(db, propertyId));
  });

  api.put('/stay-requests/:id/review', authenticateToken, staffOnly, (req: AuthRequest, res: Response) => {
    const requestId = Number(req.params.id);
    const request = getStayRequestScope(db, requestId);
    if (!request) {
      res.status(404).json({ error: 'Stay request not found' });
      return;
    }
    if (!verifyPropertyAccess(req, request.property_id, { write: true })) {
      res.status(403).json({ error: 'Access denied or property is archived' });
      return;
    }
    const parsed = stayRequestReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Choose approve or reject, with an optional remark of up to 500 characters' });
      return;
    }
    if (!reviewStayRequest(db, requestId, parsed.data.decision, parsed.data.remark)) {
      res.status(409).json({ error: 'This stay request has already been reviewed' });
      return;
    }
    logAudit(req.user!.id, 'REVIEW_STAY_REQUEST', `Stay request ID ${requestId}: ${parsed.data.decision}`, req.ip);
    notifyStayRequestReviewed(requestId, parsed.data.decision);
    res.json({ message: 'Stay request reviewed' });
  });

  api.get('/properties/:propertyId/complaints', authenticateToken, staffOnly, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const scope = ['complaints', String(propertyId)];
    const resolved = resolvePageRequest(req.query, config.JWT_SECRET, scope);
    if ('error' in resolved) {
      res.status(400).json({ error: resolved.error });
      return;
    }
    if (resolved.paginated) {
      const rows = getPropertyComplaints(db, propertyId, resolved.request);
      res.json(buildPage(rows, resolved.request, config.JWT_SECRET, scope));
      return;
    }
    res.json(getPropertyComplaints(db, propertyId));
  });

  api.put('/complaints/:id/status', authenticateToken, requireRole('superadmin', 'admin'), (req: AuthRequest, res: Response) => {
    const complaintId = Number(req.params.id);
    const complaint = getComplaintScope(db, complaintId);
    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found' });
      return;
    }
    if (!verifyPropertyAccess(req, complaint.property_id, { write: true })) {
      res.status(403).json({ error: 'Access denied or property is archived' });
      return;
    }

    const parsedBody = complaintStatusSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    const { status, resolutionNote } = parsedBody.data;

    updateComplaintStatus(db, complaintId, status, resolutionNote);

    logAudit(req.user!.id, 'UPDATE_COMPLAINT_STATUS', `Complaint ID ${complaintId} set to ${status}`, req.ip);
    res.json({ message: 'Complaint status updated' });
  });

  api.get('/properties/:propertyId/notices', authenticateToken, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const notices = getPropertyNotices(db, propertyId);
    res.json(notices);
  });

  api.post('/properties/:propertyId/notices', authenticateToken, requireRole('superadmin', 'admin'), requireExistingPropertyWrite, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    const parsedBody = noticeCreateSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Title and message are required' });
      return;
    }
    const notice = parsedBody.data;

    const id = createNotice(db, {
      propertyId,
      title: notice.title,
      message: notice.message,
      priority: notice.priority,
    });

    logAudit(req.user!.id, 'CREATE_NOTICE', `Notice: ${notice.title}`, req.ip);
    res.status(201).json({ id, message: 'Notice posted' });
  });

  api.delete('/notices/:id', authenticateToken, requireRole('superadmin', 'admin'), requireAdminPermission('canDeleteRecords', 'delete records'), (req: AuthRequest, res: Response) => {
    const noticeId = Number(req.params.id);
    const notice = getNoticeScope(db, noticeId);
    if (!notice) {
      res.status(404).json({ error: 'Notice not found' });
      return;
    }

    if (!verifyPropertyAccess(req, notice.property_id, { write: true })) {
      res.status(403).json({ error: 'Access denied or property is archived' });
      return;
    }

    deleteNotice(db, noticeId);
    logAudit(req.user!.id, 'DELETE_NOTICE', `Deleted notice: ${notice.title}`, req.ip);
    res.json({ message: 'Notice deleted' });
  });
}
