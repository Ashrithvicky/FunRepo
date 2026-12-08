import { randomInt } from 'node:crypto';
import type { Response, Router } from 'express';
import { z } from 'zod';
import { config } from '../config.ts';
import { db, logAudit } from '../db.ts';
import { adapters } from '../adapters/shared.ts';
import { authenticateToken, hashPassword, type AuthRequest } from '../auth.ts';
import { newPasswordSchema } from '../http/schemas.ts';
import { log } from '../http/logger.ts';
import { AttemptThrottle } from '../rateLimit.ts';
import { consumeResetCode, createResetCode } from '../accountRecovery.ts';
import { removePushToken, savePushToken } from '../pushTokens.ts';
import { revokeAllForUser } from '../refreshTokens.ts';

const pushTokenSchema = z.strictObject({
  token: z.string().trim().min(10).max(200),
  platform: z.enum(['android', 'ios']),
});
const forgotSchema = z.strictObject({ email: z.string().trim().toLowerCase().email().max(254) });
const resetSchema = z.strictObject({
  email: z.string().trim().toLowerCase().email().max(254),
  code: z.string().regex(/^\d{8}$/),
  newPassword: newPasswordSchema,
});

const forgotThrottle = new AttemptThrottle({ maxAttempts: 5, windowMs: 60 * 60_000 });
const resetThrottle = new AttemptThrottle({ maxAttempts: 10, windowMs: 60 * 60_000 });

export function registerAccountRoutes(api: Router): void {
  api.post('/auth/push-token', authenticateToken, (req: AuthRequest, res: Response) => {
    const parsed = pushTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'A valid device token and platform are required' });
      return;
    }
    savePushToken(db, req.user!.id, parsed.data.token, parsed.data.platform);
    res.json({ message: 'Notifications enabled for this device' });
  });

  api.delete('/auth/push-token', authenticateToken, (req: AuthRequest, res: Response) => {
    const parsed = z.strictObject({ token: z.string().trim().min(10).max(200) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'A device token is required' });
      return;
    }
    removePushToken(db, req.user!.id, parsed.data.token);
    res.json({ message: 'Notifications disabled for this device' });
  });

  api.post('/auth/forgot-password', async (req, res: Response) => {
    const key = `forgot|${req.ip}`;
    const state = forgotThrottle.check(key);
    if (state.blocked) {
      res.set('Retry-After', String(state.retryAfterSeconds)).status(429).json({ error: 'Too many requests. Please try again later.' });
      return;
    }
    forgotThrottle.recordFailure(key);
    const parsed = forgotSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email address' });
      return;
    }
    if (config.EMAIL_PROVIDER !== 'smtp') {
      res.status(503).json({ error: 'Password reset by email is unavailable. Ask your admin to reset your password.' });
      return;
    }
    const code = String(randomInt(0, 100_000_000)).padStart(8, '0');
    if (createResetCode(db, parsed.data.email, code)) {
      try {
        await adapters.email.send({
          to: parsed.data.email,
          subject: 'Your StayDesk password reset code',
          text: `Your password reset code is ${code}. It expires in 30 minutes. If you did not request it, ignore this email.`,
        });
      } catch (error) {
        log('error', 'reset_email_failed', { reason: error instanceof Error ? error.name : 'unknown' });
      }
    }
    // Identical response whether or not the account exists.
    res.json({ message: 'If that email belongs to an account, a reset code has been sent.' });
  });

  api.post('/auth/reset-password', (req, res: Response) => {
    const key = `reset|${req.ip}`;
    const state = resetThrottle.check(key);
    if (state.blocked) {
      res.set('Retry-After', String(state.retryAfterSeconds)).status(429).json({ error: 'Too many attempts. Please try again later.' });
      return;
    }
    const parsed = resetSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter your email, the 8-digit code and a new password of 8+ characters with a letter and a number' });
      return;
    }
    const userId = consumeResetCode(db, parsed.data.email, parsed.data.code, hashPassword(parsed.data.newPassword));
    if (userId === null) {
      resetThrottle.recordFailure(key);
      res.status(400).json({ error: 'The reset code is invalid or has expired' });
      return;
    }
    revokeAllForUser(db, userId);
    logAudit(userId, 'RESET_PASSWORD_BY_EMAIL', 'Password reset using an emailed code', req.ip);
    res.json({ message: 'Password updated. Sign in with your new password.' });
  });
}
