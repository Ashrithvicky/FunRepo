import type { Response, Router } from 'express';
import { db, logAudit } from '../db.ts';
import { authenticateToken, verifyPropertyAccess, type AuthRequest } from '../auth.ts';
import { today } from '../clock.ts';
import { getPaymentReceipt, getPropertyPayments } from '../queries.ts';
import {
  getPaymentForReview,
  getPaymentTenantUserId,  PaymentWriteError,
  recordVerifiedPayment,
  reviewPayment,
} from '../payments.ts';
import { paymentRecordSchema, paymentReviewSchema } from '../http/schemas.ts';
import { auditSupportAccess, staffOnly, validatePeriodQuery } from '../http/middleware.ts';
import { buildPage, resolvePageRequest } from '../http/pagination.ts';
import { config } from '../config.ts';
import { adapters } from '../adapters/shared.ts';

// Best effort: a notification failure must never change the review response.
function notifyPaymentReviewed(paymentId: number, status: 'paid' | 'rejected'): void {
  try {
    const userId = getPaymentTenantUserId(db, paymentId);
    if (userId === null) return;
    const approved = status === 'paid';
    adapters.push
      .send({
        userId,
        title: approved ? 'Payment approved' : 'Payment rejected',
        body: approved ? 'Your payment was approved and a receipt was issued.' : 'Your payment was rejected. Check the note from your property admin.',
        data: { paymentId: String(paymentId), path: '/payments' },
      })
      .catch(() => {});
  } catch {
    // Ignored by design.
  }
}

export function registerPaymentRoutes(api: Router): void {
  api.get('/properties/:propertyId/payments', authenticateToken, staffOnly, validatePeriodQuery, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    auditSupportAccess(req, 'SUPPORT_VIEW_PAYMENTS', `Property ID ${propertyId}`);
    const period = req.query.period as string | undefined;
    const scope = ['payments', String(propertyId), period ?? ''];
    const resolved = resolvePageRequest(req.query, config.JWT_SECRET, scope);
    if ('error' in resolved) {
      res.status(400).json({ error: resolved.error });
      return;
    }
    if (resolved.paginated) {
      const rows = getPropertyPayments(db, propertyId, period, resolved.request);
      res.json(buildPage(rows, resolved.request, config.JWT_SECRET, scope));
      return;
    }
    res.json(getPropertyPayments(db, propertyId, period));
  });

  api.get('/payments/:id/receipt', authenticateToken, (req: AuthRequest, res: Response) => {
    const paymentId = Number(req.params.id);
    const payment = getPaymentReceipt(db, paymentId);

    if (!payment || (req.user!.role === 'tenant' && payment.tenant_id !== req.user!.tenantId)) {
      res.status(404).json({ error: 'Receipt not found' });
      return;
    }

    if (!verifyPropertyAccess(req, payment.property_id)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    auditSupportAccess(req, 'SUPPORT_VIEW_RECEIPT', `Payment ID ${paymentId}`);
    if (payment.status !== null && payment.status !== 'paid') {
      res.status(404).json({ error: 'Receipt is available only for verified payments' });
      return;
    }
    res.json(payment);
  });

  api.post('/properties/:propertyId/payments', authenticateToken, staffOnly, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId, { write: true })) {
      res.status(403).json({ error: 'Access denied or property is archived' });
      return;
    }

    const parsedBody = paymentRecordSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Tenant, period, a positive amount, method and reference are required' });
      return;
    }
    const payment = parsedBody.data;

    try {
      const recorded = recordVerifiedPayment(
        db,
        { ...payment, propertyId },
        payment.date ?? today(),
        req.user!.id,
      );
      logAudit(req.user!.id, 'RECORD_PAYMENT', `Receipt ${recorded.receiptNo}: ₹${payment.amount} (${payment.period})`, req.ip);
      res.status(201).json({ id: recorded.id, receipt_no: recorded.receiptNo, message: 'Payment recorded' });
    } catch (error) {
      if (error instanceof PaymentWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }
  });

  api.put('/payments/:id/review', authenticateToken, staffOnly, (req: AuthRequest, res: Response) => {
    const paymentId = Number(req.params.id);
    const payment = getPaymentForReview(db, paymentId);
    if (!payment) {
      res.status(404).json({ error: 'Payment not found' });
      return;
    }
    if (!verifyPropertyAccess(req, payment.property_id, { write: true })) {
      res.status(403).json({ error: 'Access denied or property is archived' });
      return;
    }

    const parsedBody = paymentReviewSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Choose approve or reject, with an optional note of up to 500 characters' });
      return;
    }

    try {
      const outcome = reviewPayment(
        db,
        paymentId,
        parsedBody.data.decision,
        parsedBody.data.note,
        req.user!.id,
        today(),
      );
      logAudit(
        req.user!.id,
        outcome.status === 'paid' ? 'APPROVE_PAYMENT' : 'REJECT_PAYMENT',
        `Payment ID ${paymentId}`,
        req.ip,
      );
      notifyPaymentReviewed(paymentId, outcome.status);
      res.json({
        status: outcome.status,
        ...(outcome.receiptNo ? { receipt_no: outcome.receiptNo } : {}),
        message: outcome.status === 'paid' ? 'Payment approved and receipt issued' : 'Payment rejected',
      });
    } catch (error) {
      if (error instanceof PaymentWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }
  });
}
