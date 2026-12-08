import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import { startTestApi, type TestApi } from './helpers/server.ts';

const JWT_SECRET = 'integration-test-secret-0123456789abcdef';
let api: TestApi;

beforeAll(async () => {
  api = await startTestApi({ ACCESS_TOKEN_MINUTES: '1' });
}, 30_000);

afterAll(async () => {
  await api?.stop();
});

const refresh = (refreshToken: string) => api.call('POST', '/api/auth/refresh', null, { refreshToken });

async function signIn(email: string, password: string) {
  const result = await api.signIn(email, password);
  expect(result.status).toBe(200);
  return result.data as { token: string; refreshToken: string; expiresIn: number; user: { id: number } };
}

describe('access and refresh tokens', () => {
  it('returns a refresh token and the access lifetime at sign-in', async () => {
    const session = await signIn('superadmin@staydesk.in', 'SuperAdmin@123');
    expect(session.expiresIn).toBe(60);
    expect(session.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const decoded = jwt.decode(session.token) as { exp: number; iat: number };
    expect(decoded.exp - decoded.iat).toBe(60);
  });

  it('answers an expired access token with 401 token_expired and other bad tokens with 403', async () => {
    const session = await signIn('superadmin@staydesk.in', 'SuperAdmin@123');
    const payload = jwt.decode(session.token) as Record<string, unknown>;
    delete payload.exp;
    delete payload.iat;
    const expired = jwt.sign(payload, JWT_SECRET, { expiresIn: -10 });
    const response = await api.call('GET', '/api/auth/me', expired);
    expect(response.status).toBe(401);
    expect(response.data).toMatchObject({ error: 'Access token expired', code: 'token_expired' });

    const forged = jwt.sign(payload, 'another-secret-0123456789abcdef0123');
    expect((await api.call('GET', '/api/auth/me', forged)).status).toBe(403);
    expect((await api.call('GET', '/api/auth/me', session.token)).status).toBe(200);
  });

  it('rotates refresh tokens and kills the family when an old token is replayed', async () => {
    const session = await signIn('admin@staydesk.in', 'Admin@123');
    const rotated = await refresh(session.refreshToken);
    expect(rotated.status).toBe(200);
    expect(rotated.data.refreshToken).not.toBe(session.refreshToken);
    expect(rotated.data.expiresIn).toBe(60);
    const me = await api.call('GET', '/api/auth/me', rotated.data.token);
    expect(me.status).toBe(200);
    expect(me.data.user.email).toBe('admin@staydesk.in');
    const properties = await api.call('GET', '/api/properties', rotated.data.token);
    expect(properties.status).toBe(200);

    const replay = await refresh(session.refreshToken);
    expect(replay.status).toBe(401);
    expect(replay.data).toMatchObject({ error: 'Session expired. Please sign in again.', code: 'refresh_reuse_detected' });

    const child = await refresh(rotated.data.refreshToken);
    expect(child.status).toBe(401);
    expect(child.data.code).toBe('refresh_reuse_detected');
  });

  it('rejects missing, unknown and malformed refresh requests', async () => {
    expect((await api.call('POST', '/api/auth/refresh', null, {})).status).toBe(400);
    const unknown = await refresh('not-a-real-token');
    expect(unknown.status).toBe(401);
    expect(unknown.data).toMatchObject({ error: 'Invalid refresh token', code: 'invalid_refresh_token' });
  });

  it('logout revokes the token family and is idempotent', async () => {
    const session = await signIn('admin@staydesk.in', 'Admin@123');
    const first = await api.call('POST', '/api/auth/logout', null, { refreshToken: session.refreshToken });
    expect(first.status).toBe(200);
    expect(first.data).toEqual({ message: 'Signed out' });
    expect((await api.call('POST', '/api/auth/logout', null, { refreshToken: session.refreshToken })).status).toBe(200);
    expect((await api.call('POST', '/api/auth/logout', null, { refreshToken: 'nope' })).status).toBe(200);
    expect((await api.call('POST', '/api/auth/logout', null, {})).status).toBe(200);
    expect((await refresh(session.refreshToken)).status).toBe(401);
  });

  it('logout-all invalidates access tokens and every refresh token', async () => {
    const one = await signIn('superadmin@staydesk.in', 'SuperAdmin@123');
    const two = await signIn('superadmin@staydesk.in', 'SuperAdmin@123');
    expect((await api.call('POST', '/api/auth/logout-all')).status).toBe(401);
    const result = await api.call('POST', '/api/auth/logout-all', one.token);
    expect(result.status).toBe(200);
    expect((await api.call('GET', '/api/auth/me', one.token)).status).toBe(401);
    expect((await api.call('GET', '/api/auth/me', two.token)).status).toBe(401);
    expect((await refresh(one.refreshToken)).status).toBe(401);
    expect((await refresh(two.refreshToken)).status).toBe(401);
  });

  it('change-password returns a fresh session and invalidates other refresh tokens', async () => {
    const current = await signIn('arun@staydesk.in', 'Tenant@123');
    const other = await signIn('arun@staydesk.in', 'Tenant@123');
    const changed = await api.call('POST', '/api/auth/change-password', current.token, {
      currentPassword: 'Tenant@123',
      newPassword: 'Changed@1234',
    });
    expect(changed.status).toBe(200);
    expect(changed.data.expiresIn).toBe(60);
    expect((await refresh(other.refreshToken)).status).toBe(401);
    expect((await refresh(current.refreshToken)).status).toBe(401);

    const renewed = await refresh(changed.data.refreshToken);
    expect(renewed.status).toBe(200);
    expect((await api.call('GET', '/api/tenant/me', renewed.data.token)).status).toBe(200);
  });

  it('tenant password reset invalidates refresh tokens', async () => {
    const admin = await signIn('admin@staydesk.in', 'Admin@123');
    const propertyId = (admin.user as unknown as { propertyIds: number[] }).propertyIds[0];
    const tenants = (await api.call('GET', `/api/properties/${propertyId}/tenants?status=active`, admin.token)).data;
    const target = tenants.find((tenant: { email: string }) => tenant.email === 'karthik@staydesk.in');
    const live = await signIn('karthik@staydesk.in', 'Tenant@123');
    expect((await api.call('POST', `/api/tenants/${target.id}/reset-password`, admin.token)).status).toBe(200);
    expect((await refresh(live.refreshToken)).status).toBe(401);
  });

  // Decision: a checked-out tenant gets 403 on refresh, matching sign-in's stay-ended response.
  it('blocks refresh for a checked-out tenant with the sign-in stay-ended 403', async () => {
    const admin = await signIn('admin@staydesk.in', 'Admin@123');
    const propertyId = (admin.user as unknown as { propertyIds: number[] }).propertyIds[0];
    const rooms = (await api.call('GET', `/api/properties/${propertyId}/rooms`, admin.token)).data;
    const room = rooms.find((candidate: { beds: Array<{ tenant_id: number | null }> }) => candidate.beds.some((bed) => !bed.tenant_id));
    const bed = room.beds.find((candidate: { tenant_id: number | null }) => !candidate.tenant_id);
    const created = await api.call('POST', `/api/properties/${propertyId}/tenants`, admin.token, {
      name: 'Token Tenant', phone: '9000033333', email: 'tokens@example.test', roomId: room.id, bedId: bed.id,
      rent: 5000, deposit: 0, joinedDate: '2026-12-01', createPortalAccount: true,
    });
    expect(created.status).toBe(201);
    const session = await signIn('tokens@example.test', created.data.temporaryPassword);

    await api.call('POST', `/api/tenants/${created.data.id}/checkout`, admin.token, {});
    const blocked = await refresh(session.refreshToken);
    expect(blocked.status).toBe(403);
    expect(blocked.data.error).toMatch(/stay has ended/);
    expect((await refresh(session.refreshToken)).status).toBe(401);
  });

  it('suspending an admin invalidates their refresh tokens', async () => {
    const superadmin = await signIn('superadmin@staydesk.in', 'SuperAdmin@123');
    const admin = await signIn('admin@staydesk.in', 'Admin@123');
    const suspended = await api.call('POST', `/api/superadmin/admins/${admin.user.id}/status`, superadmin.token, {
      isActive: false,
    });
    expect(suspended.status).toBe(200);
    expect((await refresh(admin.refreshToken)).status).toBe(401);
    expect((await api.signIn('admin@staydesk.in', 'Admin@123')).status).toBe(403);
  });
});
