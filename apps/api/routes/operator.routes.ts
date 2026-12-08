import type { NextFunction, Request, Response, Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.ts';
import { db, logAudit } from '../db.ts';
import { authenticateToken, comparePassword, hashPassword, requireRole, type AuthRequest } from '../auth.ts';
import { AttemptThrottle } from '../rateLimit.ts';
import {
  OPERATOR_AUDIENCE,
  createAppDeletionRequest,
  findOperatorByEmail,
  findOperatorById,
  getAppDeletionQueue,
  getOwnAppDeletionRequests,
  getPlatformOverview,
  operatorTokenKey,
  reviewAppDeletionRequest,
} from '../operators.ts';

const OPERATOR_TOKEN_SECONDS = 30 * 60;
const tokenKey = operatorTokenKey(config.JWT_SECRET);
const signInThrottle = new AttemptThrottle({ maxAttempts: config.AUTH_MAX_FAILED_ATTEMPTS, windowMs: config.AUTH_LOCKOUT_MINUTES * 60_000 });
// Verified once so unknown emails cost the same as wrong passwords.
const DUMMY_HASH = hashPassword('unused-operator-password');

const signInSchema = z.strictObject({ email: z.string().trim().email().max(254), password: z.string().min(1).max(128) });
const requestSchema = z.strictObject({ reason: z.string().trim().max(1000).optional().default('') });
const reviewSchema = z.strictObject({
  decision: z.enum(['approve', 'reject']),
  note: z.string().trim().max(1000).optional().default(''),
});

interface OperatorRequest extends Request {
  operator?: { id: number; name: string; email: string };
}

function authenticateOperator(req: OperatorRequest, res: Response, next: NextFunction): void {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) {
    res.status(401).json({ error: 'Operator access token required' });
    return;
  }
  try {
    const decoded = jwt.verify(token, tokenKey, { audience: OPERATOR_AUDIENCE }) as { id: number; tokenVersion: number };
    const operator = findOperatorById(db, decoded.id);
    if (!operator || !operator.is_active || operator.token_version !== decoded.tokenVersion) {
      res.status(401).json({ error: 'Operator session is no longer valid' });
      return;
    }
    req.operator = { id: operator.id, name: operator.name, email: operator.email };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired operator token' });
  }
}

export function registerOperatorRoutes(api: Router): void {
  api.post('/operator/sign-in', (req, res: Response) => {
    const parsed = signInSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }
    const { email, password } = parsed.data;
    const key = `${req.ip}|${email.toLowerCase()}`;
    const state = signInThrottle.check(key);
    if (state.blocked) {
      res.set('Retry-After', String(state.retryAfterSeconds)).status(429).json({ error: 'Too many failed sign-in attempts. Try again later.' });
      return;
    }
    const operator = findOperatorByEmail(db, email);
    const valid = comparePassword(password, operator?.password_hash ?? DUMMY_HASH) && operator !== undefined && operator.is_active === 1;
    if (!valid || !operator) {
      signInThrottle.recordFailure(key);
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }
    signInThrottle.reset(key);
    const token = jwt.sign({ id: operator.id, tokenVersion: operator.token_version }, tokenKey, {
      audience: OPERATOR_AUDIENCE,
      expiresIn: OPERATOR_TOKEN_SECONDS,
    });
    logAudit(null, 'OPERATOR_SIGN_IN', `Operator ID ${operator.id}`, req.ip);
    res.json({ token, expiresIn: OPERATOR_TOKEN_SECONDS, operator: { id: operator.id, name: operator.name, email: operator.email } });
  });

  api.get('/operator/me', authenticateOperator, (req: OperatorRequest, res: Response) => {
    res.json(req.operator);
  });

  api.get('/operator/overview', authenticateOperator, (_req, res: Response) => {
    res.json(getPlatformOverview(db));
  });

  api.get('/operator/app-deletion-requests', authenticateOperator, (_req, res: Response) => {
    res.json(getAppDeletionQueue(db));
  });

  api.put('/operator/app-deletion-requests/:id/review', authenticateOperator, (req: OperatorRequest, res: Response) => {
    const parsed = reviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a valid decision and note of at most 1000 characters' });
      return;
    }
    const id = Number(req.params.id);
    const result = reviewAppDeletionRequest(db, id, req.operator!.id, parsed.data.decision, parsed.data.note);
    if (result === 'not_found') {
      res.status(404).json({ error: 'App deletion request not found' });
      return;
    }
    if (result === 'already_reviewed') {
      res.status(409).json({ error: 'App deletion request has already been reviewed' });
      return;
    }
    logAudit(null, 'OPERATOR_REVIEW_APP_DELETION', `Operator ID ${req.operator!.id}, request ID ${id}: ${parsed.data.decision}`, req.ip);
    res.json({ message: 'Decision recorded. No data has been deleted.' });
  });

  api.post('/superadmin/app-deletion-requests', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Reason must be at most 1000 characters' });
      return;
    }
    const id = createAppDeletionRequest(db, req.user!.id, parsed.data.reason);
    if (id === null) {
      res.status(409).json({ error: 'You already have a pending app deletion request' });
      return;
    }
    logAudit(req.user!.id, 'REQUEST_APP_DELETION', `Request ID ${id}`, req.ip);
    res.status(201).json({ id, message: 'Request sent to the platform operator. No data has been deleted.' });
  });

  api.get('/superadmin/app-deletion-requests', authenticateToken, requireRole('superadmin'), (req: AuthRequest, res: Response) => {
    res.json(getOwnAppDeletionRequests(db, req.user!.id));
  });
}
