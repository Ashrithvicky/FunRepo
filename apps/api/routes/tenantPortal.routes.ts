import type { Response, Router } from 'express';
import { db, logAudit } from '../db.ts';
import { authenticateToken, verifyPropertyAccess, type AuthRequest } from '../auth.ts';
import {
  getTenantComplaints,
  getTenantIdentityForUser,
  getTenantLedger,
  getTenantPayments,
  getTenantRequests,
  getTenantRoommates,
  getTenantStay,
} from '../queries.ts';
import { PaymentWriteError, submitTenantPayment } from '../payments.ts';
import { currentPeriod, today } from '../clock.ts';
import { createComplaint, createStayRequest } from '../operations.ts';
import {
  tenantComplaintCreateSchema,
  tenantLedgerQuerySchema,
  tenantPaymentSubmitSchema,
  tenantRequestCreateSchema,
} from '../http/schemas.ts';

export function registerTenantPortalRoutes(api: Router): void {
  api.get('/tenant/me', authenticateToken, (req: AuthRequest, res: Response) => {
    if (req.user!.role !== 'tenant') {
      res.status(403).json({ error: 'Tenant portal is for registered tenants' });
      return;
    }

    const tenant = getTenantStay(db, req.user!.id, currentPeriod());

    if (!tenant) {
      res.status(404).json({ error: 'Tenant record not found' });
      return;
    }

    res.json(tenant);
  });

  api.get('/tenant/roommates', authenticateToken, (req: AuthRequest, res: Response) => {
    if (req.user!.role !== 'tenant') {
      res.status(403).json({ error: 'Only tenants can view roommates' });
      return;
    }

    const roommates = getTenantRoommates(db, req.user!.id);
    if (!roommates) {
      res.status(404).json({ error: 'Stay not found' });
      return;
    }

    const sanitized = roommates.map((r) => ({
      id: r.id,
      name: r.name,
      bedNumber: r.bed_number,
      phone: r.phone ?? '',
    }));

    res.json(sanitized);
  });

  api.get('/tenant/payments', authenticateToken, (req: AuthRequest, res: Response) => {
    if (req.user!.role !== 'tenant') {
      res.status(403).json({ error: 'Tenant access only' });
      return;
    }

    const payments = getTenantPayments(db, req.user!.id);
    if (!payments) {
      res.status(404).json({ error: 'Stay not found' });
      return;
    }

    res.json(payments);
  });

  api.post('/tenant/payments', authenticateToken, (req: AuthRequest, res: Response) => {
    if (req.user!.role !== 'tenant') {
      res.status(403).json({ error: 'Tenant access only' });
      return;
    }

    const stay = getTenantIdentityForUser(db, req.user!.id);
    if (!stay) {
      res.status(404).json({ error: 'Stay not found' });
      return;
    }
    if (!verifyPropertyAccess(req, stay.property_id, { write: true })) {
      res.status(403).json({ error: 'This property is archived' });
      return;
    }

    const parsedBody = tenantPaymentSubmitSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Enter a positive amount and the transaction reference or UTR number' });
      return;
    }
    const submission = parsedBody.data;

    try {
      const id = submitTenantPayment(
        db,
        {
          propertyId: stay.property_id,
          tenantId: stay.id,
          period: submission.period ?? currentPeriod(),
          amount: submission.amount,
          method: submission.method,
          ref: submission.ref,
        },
        today(),
      );
      logAudit(req.user!.id, 'SUBMIT_PAYMENT', `Payment ID ${id}: ₹${submission.amount}`, req.ip);
      res.status(201).json({
        id,
        status: 'pending',
        message: 'Payment submitted for admin verification. A receipt is issued once it is approved.',
      });
    } catch (error) {
      if (error instanceof PaymentWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }
  });

  api.get('/tenant/ledger', authenticateToken, (req: AuthRequest, res: Response) => {
    if (req.user!.role !== 'tenant') {
      res.status(403).json({ error: 'Tenant access only' });
      return;
    }

    const parsedQuery = tenantLedgerQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      res.status(400).json({ error: 'Use valid fromPeriod and toPeriod values in YYYY-MM format, no more than 20 years apart' });
      return;
    }

    const tenant = getTenantIdentityForUser(db, req.user!.id);
    if (!tenant) {
      res.status(404).json({ error: 'Stay not found' });
      return;
    }

    const { fromPeriod, toPeriod } = parsedQuery.data;
    res.json(getTenantLedger(db, tenant.id, fromPeriod, toPeriod));
  });

  api.post('/tenant/complaints', authenticateToken, (req: AuthRequest, res: Response) => {
    if (req.user!.role !== 'tenant') {
      res.status(403).json({ error: 'Tenant access only' });
      return;
    }

    const myStay = getTenantIdentityForUser(db, req.user!.id);
    if (!myStay) {
      res.status(404).json({ error: 'Stay not found' });
      return;
    }
    if (!verifyPropertyAccess(req, myStay.property_id, { write: true })) {
      res.status(403).json({ error: 'This property is archived' });
      return;
    }

    const parsedBody = tenantComplaintCreateSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Title and description are required' });
      return;
    }
    const complaint = parsedBody.data;

    const id = createComplaint(db, {
      propertyId: myStay.property_id,
      tenantId: myStay.id,
      title: complaint.title,
      description: complaint.description,
      category: complaint.category,
      priority: complaint.priority,
    });

    res.status(201).json({ id, message: 'Complaint submitted' });
  });

  api.get('/tenant/complaints', authenticateToken, (req: AuthRequest, res: Response) => {
    if (req.user!.role !== 'tenant') {
      res.status(403).json({ error: 'Tenant access only' });
      return;
    }

    const complaints = getTenantComplaints(db, req.user!.id);
    if (!complaints) {
      res.status(404).json({ error: 'Stay not found' });
      return;
    }

    res.json(complaints);
  });

  api.post('/tenant/requests', authenticateToken, (req: AuthRequest, res: Response) => {
    if (req.user!.role !== 'tenant') {
      res.status(403).json({ error: 'Tenant access only' });
      return;
    }

    const myStay = getTenantIdentityForUser(db, req.user!.id);
    if (!myStay) {
      res.status(404).json({ error: 'Stay not found' });
      return;
    }
    if (!verifyPropertyAccess(req, myStay.property_id, { write: true })) {
      res.status(403).json({ error: 'This property is archived' });
      return;
    }

    const parsedBody = tenantRequestCreateSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Request type, title, and description are required' });
      return;
    }
    const request = parsedBody.data;

    const id = createStayRequest(db, {
      propertyId: myStay.property_id,
      tenantId: myStay.id,
      requestType: request.request_type,
      title: request.title,
      description: request.description,
      targetDate: request.target_date,
    });

    res.status(201).json({ id, message: 'Request submitted successfully' });
  });

  api.get('/tenant/requests', authenticateToken, (req: AuthRequest, res: Response) => {
    if (req.user!.role !== 'tenant') {
      res.status(403).json({ error: 'Tenant access only' });
      return;
    }

    const requests = getTenantRequests(db, req.user!.id);
    if (!requests) {
      res.status(404).json({ error: 'Stay not found' });
      return;
    }

    res.json(requests);
  });
}
