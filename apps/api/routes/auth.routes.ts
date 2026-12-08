import type { Request, Response, Router } from 'express';
import { db, logAudit } from '../db.ts';
import { z } from 'zod';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  authenticateToken,
  buildSessionToken,
  comparePassword,
  DEFAULT_ADMIN_PERMISSIONS,
  generateToken,
  hashPassword,
  parseAdminPermissions,
  type AuthRequest,
} from '../auth.ts';
import {
  getAdminProperties,
  getAuthUser,
  getPropertySharingRents,
  getSignInUserByEmail,
  getSuperadminProperties,
  getTenantDetailsForAuthUser,
  getTokenUser,
} from '../queries.ts';
import {
  findRefreshToken,
  issueRefreshToken,
  purgeExpiredRefreshTokens,
  revokeFamily,
  rotateRefreshToken,
} from '../refreshTokens.ts';
import { config } from '../config.ts';
import { AdminWriteError, submitAdminSignupRequest } from '../admins.ts';
import { getUserCredentials, revokeAllSessions, setUserPassword, updateUserProfile } from '../users.ts';
import { AttemptThrottle } from '../rateLimit.ts';
import { adminSignupSchema, changePasswordSchema, profileUpdateSchema } from '../http/schemas.ts';

const signInThrottle = new AttemptThrottle({
  maxAttempts: config.AUTH_MAX_FAILED_ATTEMPTS,
  windowMs: config.AUTH_LOCKOUT_MINUTES * 60_000,
});
const passwordChangeThrottle = new AttemptThrottle({
  maxAttempts: config.AUTH_MAX_FAILED_ATTEMPTS,
  windowMs: config.AUTH_LOCKOUT_MINUTES * 60_000,
});
const signupThrottle = new AttemptThrottle({ maxAttempts: 5, windowMs: 60 * 60_000 });

const refreshThrottle = new AttemptThrottle({
  maxAttempts: config.AUTH_MAX_FAILED_ATTEMPTS,
  windowMs: config.AUTH_LOCKOUT_MINUTES * 60_000,
});
const refreshBodySchema = z.object({ refreshToken: z.string().min(1).max(512) });
const STAY_ENDED_MESSAGE = 'Your stay has ended. Please contact your property admin.';

const handleSignIn = (req: Request, res: Response) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }

  const throttleKey = `${req.ip}|${email.trim().toLowerCase()}`;
  const throttleState = signInThrottle.check(throttleKey);
  if (throttleState.blocked) {
    res.set('Retry-After', String(throttleState.retryAfterSeconds));
    res.status(429).json({
      error: `Too many failed sign-in attempts. Try again in ${Math.ceil(throttleState.retryAfterSeconds / 60)} minute(s).`,
    });
    return;
  }

  const user = getSignInUserByEmail(db, email.trim());
  if (!user || !comparePassword(password, user.password_hash)) {
    signInThrottle.recordFailure(throttleKey);
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }
  signInThrottle.reset(throttleKey);

  if (user.is_active === 0) {
    res.status(403).json({ error: 'Your account has been suspended. Please contact your Super Admin.' });
    return;
  }

  const tokenVersion = user.token_version ?? 1;
  const session = buildSessionToken(user, tokenVersion);
  if (!session.ok) {
    res.status(403).json({ error: STAY_ENDED_MESSAGE });
    return;
  }
  const { token, tenantId, propertyIds, permissions } = session;
  const refresh = issueRefreshToken(db, {
    userId: user.id,
    tokenVersion,
    ttlDays: config.REFRESH_TOKEN_DAYS,
    userAgent: req.get('user-agent'),
    ip: req.ip,
  });
  purgeExpiredRefreshTokens(db);

  logAudit(user.id, 'USER_SIGN_IN', `Role: ${user.role}`, req.ip);

  res.json({
    token,
    refreshToken: refresh.token,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      tenantId,
      propertyIds,
      is_active: user.is_active !== 0,
      permissions,
    },
  });
};

export function registerAuthRoutes(api: Router): void {
  api.post('/auth/sign-in', handleSignIn);

  api.post('/auth/admin-signup', (req: Request, res: Response) => {
    const signupKey = String(req.ip);
    const signupState = signupThrottle.check(signupKey);
    if (signupState.blocked) {
      res.set('Retry-After', String(signupState.retryAfterSeconds));
      res.status(429).json({ error: 'Too many signup requests. Please try again later.' });
      return;
    }
    signupThrottle.recordFailure(signupKey);

    const parsedBody = adminSignupSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Enter a valid name, email, phone number, and password' });
      return;
    }

    const { name, email, phone, password, requestedPropertyId } = parsedBody.data;
    const normalizedEmail = email.toLowerCase();
    const passwordHash = hashPassword(password);
    let result: { id: number; action: 're-submitted' | 'submitted' };
    try {
      result = submitAdminSignupRequest(db, {
        name,
        email: normalizedEmail,
        phone,
        passwordHash,
        requestedPropertyId,
      });
    } catch (error) {
      if (error instanceof AdminWriteError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      throw error;
    }

    logAudit(null, 'ADMIN_SIGNUP_REQUEST', `Admin request ${result.action}: ${normalizedEmail}`, req.ip);
    res.status(201).json({ id: result.id, message: 'Admin access request submitted for Super Admin approval' });
  });

  api.get('/auth/me', authenticateToken, (req: AuthRequest, res: Response) => {
    const rawUser = getAuthUser(db, req.user!.id);
    if (!rawUser) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const user = {
      id: rawUser.id,
      name: rawUser.name,
      email: rawUser.email,
      role: rawUser.role,
      phone: rawUser.phone,
      is_active: rawUser.is_active !== 0,
      permissions:
        rawUser.role === 'superadmin'
          ? { ...DEFAULT_ADMIN_PERMISSIONS }
          : rawUser.role === 'admin'
          ? parseAdminPermissions(rawUser.permissions)
          : undefined,
    };

    let tenantDetails: any = null;
    let properties: any[] = [];

    if (user.role === 'tenant') {
      tenantDetails = getTenantDetailsForAuthUser(db, user.id);
    } else if (user.role === 'admin') {
      properties = getAdminProperties(db, user.id).map((p) => ({
        ...p,
        sharing_rents: getPropertySharingRents(db, Number(p.id)),
      }));
    } else if (user.role === 'superadmin') {
      properties = getSuperadminProperties(db).map((p) => ({
        ...p,
        sharing_rents: getPropertySharingRents(db, Number(p.id)),
      }));
    }

    res.json({
      user,
      tenantDetails,
      properties,
    });
  });

  api.put('/auth/profile', authenticateToken, (req: AuthRequest, res: Response) => {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid name and phone number' });
      return;
    }
    updateUserProfile(db, req.user!.id, parsed.data);
    logAudit(req.user!.id, 'UPDATE_PROFILE', 'Profile updated', req.ip);
    res.json({ message: 'Profile updated' });
  });

  api.post('/auth/change-password', authenticateToken, (req: AuthRequest, res: Response) => {
    const parsedBody = changePasswordSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'New password must be 8-128 characters with at least one letter and one number' });
      return;
    }
    const { currentPassword, newPassword } = parsedBody.data;
    if (currentPassword === newPassword) {
      res.status(400).json({ error: 'New password must be different from the current password' });
      return;
    }

    const throttleKey = `user:${req.user!.id}`;
    const throttleState = passwordChangeThrottle.check(throttleKey);
    if (throttleState.blocked) {
      res.set('Retry-After', String(throttleState.retryAfterSeconds));
      res.status(429).json({ error: 'Too many failed attempts. Please try again later.' });
      return;
    }

    const credentials = getUserCredentials(db, req.user!.id);
    if (!credentials || !comparePassword(currentPassword, credentials.password_hash)) {
      passwordChangeThrottle.recordFailure(throttleKey);
      res.status(400).json({ error: 'Current password is incorrect' });
      return;
    }
    passwordChangeThrottle.reset(throttleKey);

    const tokenVersion = Number(credentials.token_version ?? 1) + 1;
    setUserPassword(db, req.user!.id, hashPassword(newPassword), tokenVersion);
    logAudit(req.user!.id, 'CHANGE_PASSWORD', 'Password changed by account owner', req.ip);

    // Other sessions are revoked by the token-version bump; this session continues on a fresh token.
    const token = generateToken({ ...req.user!, tokenVersion });
    const refresh = issueRefreshToken(db, {
      userId: req.user!.id,
      tokenVersion,
      ttlDays: config.REFRESH_TOKEN_DAYS,
      userAgent: req.get('user-agent'),
      ip: req.ip,
    });
    res.json({
      token,
      refreshToken: refresh.token,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      message: 'Password updated. Other devices have been signed out.',
    });
  });

  // A checked-out tenant gets 403 (same as sign-in), and their refresh family is revoked.
  api.post('/auth/refresh', (req: Request, res: Response) => {
    const throttleKey = String(req.ip);
    const throttleState = refreshThrottle.check(throttleKey);
    if (throttleState.blocked) {
      res.set('Retry-After', String(throttleState.retryAfterSeconds));
      res.status(429).json({ error: 'Too many failed refresh attempts. Please try again later.' });
      return;
    }

    const parsedBody = refreshBodySchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'refreshToken is required' });
      return;
    }
    const presented = parsedBody.data.refreshToken;
    const meta = { userAgent: req.get('user-agent'), ip: req.ip };

    const invalid = () => {
      refreshThrottle.recordFailure(throttleKey);
      res.status(401).json({ error: 'Invalid refresh token', code: 'invalid_refresh_token' });
    };

    const record = findRefreshToken(db, presented);
    if (!record) {
      invalid();
      return;
    }

    if (!record.revoked_at) {
      const tokenUser = getTokenUser(db, record.user_id);
      const authUser = getAuthUser(db, record.user_id);
      if (!tokenUser || !authUser || tokenUser.is_active === 0) {
        revokeFamily(db, record.family_id);
        invalid();
        return;
      }
      const currentVersion = tokenUser.token_version ?? 1;
      if (record.token_version !== currentVersion) {
        revokeFamily(db, record.family_id);
        invalid();
        return;
      }
      const session = buildSessionToken(authUser, currentVersion);
      if (!session.ok) {
        revokeFamily(db, record.family_id);
        res.status(403).json({ error: STAY_ENDED_MESSAGE });
        return;
      }

      const rotated = rotateRefreshToken(db, presented, {
        currentTokenVersion: currentVersion,
        ttlDays: config.REFRESH_TOKEN_DAYS,
        ...meta,
      });
      if (rotated.status === 'ok') {
        refreshThrottle.reset(throttleKey);
        purgeExpiredRefreshTokens(db);
        res.json({
          token: session.token,
          refreshToken: rotated.issued.token,
          expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        });
        return;
      }
      if (rotated.status === 'invalid') {
        invalid();
        return;
      }
    } else {
      rotateRefreshToken(db, presented, { currentTokenVersion: 0, ttlDays: config.REFRESH_TOKEN_DAYS });
    }

    refreshThrottle.recordFailure(throttleKey);
    logAudit(record.user_id, 'REFRESH_TOKEN_REUSE', 'Rotated refresh token reused; session family revoked', req.ip);
    res.status(401).json({
      error: 'Session expired. Please sign in again.',
      code: 'refresh_reuse_detected',
    });
  });

  api.post('/auth/logout', (req: Request, res: Response) => {
    const parsedBody = refreshBodySchema.safeParse(req.body);
    if (parsedBody.success) {
      const record = findRefreshToken(db, parsedBody.data.refreshToken);
      if (record) {
        revokeFamily(db, record.family_id);
        logAudit(record.user_id, 'USER_SIGN_OUT', 'Refresh token family revoked', req.ip);
      }
    }
    res.json({ message: 'Signed out' });
  });

  api.post('/auth/logout-all', authenticateToken, (req: AuthRequest, res: Response) => {
    revokeAllSessions(db, req.user!.id);
    logAudit(req.user!.id, 'LOGOUT_ALL', 'All sessions revoked', req.ip);
    res.json({ message: 'Signed out of all devices' });
  });
}
