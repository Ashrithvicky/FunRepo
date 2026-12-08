import { randomBytes } from 'node:crypto';
import type { Response, Router } from 'express';
import { z } from 'zod';
import { config } from '../config.ts';
import { db, logAudit } from '../db.ts';
import { adapters } from '../adapters/shared.ts';
import { hashPassword, authenticateToken, verifyPropertyAccess, type AuthRequest } from '../auth.ts';
import { requireExistingPropertyWrite, staffOnly } from '../http/middleware.ts';
import { tenantApplicationSchema } from '../http/schemas.ts';
import { log } from '../http/logger.ts';
import { AttemptThrottle } from '../rateLimit.ts';
import { TenantCreationError } from '../tenants.ts';
import {
  ApplicationError,
  approveApplication,
  listApplications,
  markIdentityVerified,
  rejectApplication,
  reissueEmailToken,
  submitApplication,
  verifyApplicationEmail,
} from '../applications.ts';

const submitSchema = tenantApplicationSchema;
const verifySchema = z.strictObject({ code: z.string().regex(/^[1-9]\d{0,14}\.[A-Za-z0-9_-]{20,64}$/) });
const resendSchema = z.strictObject({ email: z.string().trim().toLowerCase().email().max(254) });
const approveSchema = z.strictObject({
  roomId: z.coerce.number().int().positive(),
  bedId: z.coerce.number().int().positive(),
  rent: z.coerce.number().min(0).max(10_000_000),
  deposit: z.coerce.number().min(0).max(10_000_000).default(0),
  joinedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
const rejectSchema = z.strictObject({ note: z.string().trim().max(1000).optional().default('') });

const publicThrottle = new AttemptThrottle({ maxAttempts: 10, windowMs: 60 * 60_000 });
const emailConfigured = () => config.EMAIL_PROVIDER === 'smtp';

// The verification code is only ever passed to the email adapter, never logged or returned.
async function sendVerificationEmail(email: string, applicationId: number, token: string): Promise<boolean> {
  try {
    await adapters.email.send({
      to: email,
      subject: 'Verify your email for your StayDesk application',
      text: `Your verification code is ${applicationId}.${token}\nIt expires in 24 hours. Enter it in the StayDesk app.`,
    });
    return true;
  } catch (error) {
    log('error', 'verification_email_failed', { applicationId, reason: error instanceof Error ? error.name : 'unknown' });
    return false;
  }
}

function handleKnownError(error: unknown, res: Response): boolean {
  if (error instanceof ApplicationError || error instanceof TenantCreationError) {
    res.status(error.statusCode).json({ error: error.message });
    return true;
  }
  return false;
}

export function registerApplicationRoutes(api: Router): void {
  api.post('/public/tenant-applications', async (req, res: Response) => {
    const key = `apply|${req.ip}`;
    const state = publicThrottle.check(key);
    if (state.blocked) {
      res.set('Retry-After', String(state.retryAfterSeconds)).status(429).json({ error: 'Too many attempts. Please try again later.' });
      return;
    }
    publicThrottle.recordFailure(key);
    if (!emailConfigured()) {
      res.status(503).json({ error: 'Applications are unavailable because email delivery is not configured' });
      return;
    }
    const parsed = submitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid invitation code, name, phone, email, ID details and a strong password' });
      return;
    }
    const { password, ...details } = parsed.data;
    const token = randomBytes(32).toString('base64url');
    try {
      const { id, propertyId } = submitApplication(db, { ...details, passwordHash: hashPassword(password) }, token);
      logAudit(null, 'SUBMIT_TENANT_APPLICATION', `Property ID ${propertyId}, application ID ${id}`, req.ip);
      const emailSent = await sendVerificationEmail(details.email, id, token);
      res.status(201).json({
        id,
        emailSent,
        message: emailSent
          ? 'Application submitted. Enter the verification code sent to your email.'
          : 'Application submitted, but the verification email could not be sent. Request a new code shortly.',
      });
    } catch (error) {
      if (!handleKnownError(error, res)) throw error;
    }
  });

  api.post('/public/tenant-applications/verify-email', (req, res: Response) => {
    const key = `verify|${req.ip}`;
    const state = publicThrottle.check(key);
    if (state.blocked) {
      res.set('Retry-After', String(state.retryAfterSeconds)).status(429).json({ error: 'Too many attempts. Please try again later.' });
      return;
    }
    const parsed = verifySchema.safeParse(req.body);
    const [idText, token] = parsed.success ? parsed.data.code.split('.') : [];
    if (!parsed.success || !verifyApplicationEmail(db, Number(idText), token)) {
      publicThrottle.recordFailure(key);
      res.status(400).json({ error: 'The verification code is invalid or has expired' });
      return;
    }
    res.json({ message: 'Email verified. Your application is awaiting property review.' });
  });

  api.post('/public/tenant-applications/resend-verification', async (req, res: Response) => {
    const key = `resend|${req.ip}`;
    const state = publicThrottle.check(key);
    if (state.blocked) {
      res.set('Retry-After', String(state.retryAfterSeconds)).status(429).json({ error: 'Too many attempts. Please try again later.' });
      return;
    }
    publicThrottle.recordFailure(key);
    const parsed = resendSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email address' });
      return;
    }
    if (!emailConfigured()) {
      res.status(503).json({ error: 'Email delivery is not configured' });
      return;
    }
    const token = randomBytes(32).toString('base64url');
    const id = reissueEmailToken(db, parsed.data.email, token);
    if (id !== null) await sendVerificationEmail(parsed.data.email, id, token);
    // Same response whether or not an application exists, so emails cannot be enumerated.
    res.json({ message: 'If an application is awaiting verification, a new code has been sent.' });
  });

  api.get('/properties/:propertyId/tenant-applications', authenticateToken, staffOnly, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId)) {
      res.status(403).json({ error: 'Access denied to this property' });
      return;
    }
    res.json(listApplications(db, propertyId));
  });

  api.post('/properties/:propertyId/tenant-applications/:id/verify-identity', authenticateToken, staffOnly, requireExistingPropertyWrite, (req: AuthRequest, res: Response) => {
    const id = Number(req.params.id);
    if (!markIdentityVerified(db, Number(req.params.propertyId), id, req.user!.id)) {
      res.status(404).json({ error: 'Pending application not found or identity already verified' });
      return;
    }
    logAudit(req.user!.id, 'VERIFY_APPLICANT_IDENTITY', `Application ID ${id}`, req.ip);
    res.json({ message: 'Identity marked as verified' });
  });

  api.post('/properties/:propertyId/tenant-applications/:id/approve', authenticateToken, staffOnly, requireExistingPropertyWrite, (req: AuthRequest, res: Response) => {
    const parsed = approveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Choose a room and bed, and provide valid rent, deposit and joining date' });
      return;
    }
    const id = Number(req.params.id);
    try {
      const created = approveApplication(db, Number(req.params.propertyId), id, req.user!.id, parsed.data);
      logAudit(req.user!.id, 'APPROVE_TENANT_APPLICATION', `Application ID ${id}, tenant ID ${created.tenantId}`, req.ip);
      res.json({ tenantId: created.tenantId, bedNumber: created.bedNumber, message: 'Application approved and bed assigned' });
    } catch (error) {
      if (!handleKnownError(error, res)) throw error;
    }
  });

  api.post('/properties/:propertyId/tenant-applications/:id/reject', authenticateToken, staffOnly, requireExistingPropertyWrite, (req: AuthRequest, res: Response) => {
    const parsed = rejectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Note must be at most 1000 characters' });
      return;
    }
    const id = Number(req.params.id);
    try {
      rejectApplication(db, Number(req.params.propertyId), id, req.user!.id, parsed.data.note);
      logAudit(req.user!.id, 'REJECT_TENANT_APPLICATION', `Application ID ${id}`, req.ip);
      res.json({ message: 'Application rejected' });
    } catch (error) {
      if (!handleKnownError(error, res)) throw error;
    }
  });
}
