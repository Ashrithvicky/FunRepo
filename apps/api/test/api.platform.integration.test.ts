import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApi, type TestApi } from './helpers/server.ts';

let api: TestApi;
let tenantToken: string;
let adminToken: string;

beforeAll(async () => {
  api = await startTestApi();
  tenantToken = (await api.signIn('arun@staydesk.in', 'Tenant@123')).data.token;
  adminToken = (await api.signIn('admin@staydesk.in', 'Admin@123')).data.token;
}, 60_000);

afterAll(async () => {
  await api?.stop();
});

const idemHeaders = (key: string) => ({ 'Idempotency-Key': key });

describe('API versioning', () => {
  it('serves /api/v1 and the legacy /api alias identically', async () => {
    const legacy = await api.call('GET', '/api/properties', adminToken);
    const v1 = await api.call('GET', '/api/v1/properties', adminToken);
    expect(legacy.status).toBe(200);
    expect(v1.status).toBe(200);
    expect(v1.data).toEqual(legacy.data);
    expect(v1.headers.get('x-api-version')).toBe('1');
    expect(legacy.headers.get('x-api-version')).toBeNull();

    const signIn = await api.call('POST', '/api/v1/auth/sign-in', null, { email: 'admin@staydesk.in', password: 'Admin@123' });
    expect(signIn.status).toBe(200);
  });

  it('keeps the JSON 404 under both prefixes', async () => {
    for (const path of ['/api', '/api/nope', '/api/v1/nope']) {
      const res = await api.call('GET', path, null);
      expect(res.status).toBe(404);
      expect(res.data.error).toBe('API endpoint not found');
    }
  });
});

describe('request ids', () => {
  it('echoes a valid inbound id and generates one otherwise', async () => {
    const echoed = await api.call('GET', '/api/health', null, undefined, { 'X-Request-Id': 'trace-123.abc' });
    expect(echoed.headers.get('x-request-id')).toBe('trace-123.abc');

    const generated = await api.call('GET', '/api/health', null, undefined, { 'X-Request-Id': 'bad id with spaces!' });
    expect(generated.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('adds requestId to route error bodies and the header on all errors', async () => {
    const denied = await api.call('GET', '/api/properties', null, undefined, { 'X-Request-Id': 'req-401' });
    expect(denied.status).toBe(401);
    expect(denied.data).toEqual({ error: 'Access token required', requestId: 'req-401' });

    const missing = await api.call('GET', '/api/v1/nope', null, undefined, { 'X-Request-Id': 'req-404' });
    expect(missing.headers.get('x-request-id')).toBe('req-404');
  });
});

describe('stay request reviews', () => {
  it('lets assigned staff review requests once, without changing occupancy', async () => {
    const me = await api.call('GET', '/api/auth/me', tenantToken);
    const propertyId = me.data.tenantDetails.property_id;
    const stayBefore = await api.call('GET', '/api/tenant/me', tenantToken);
    const created = await api.call('POST', '/api/tenant/requests', tenantToken, {
      request_type: 'Move Out', title: 'Moving', description: 'Please review',
    });
    expect(created.status).toBe(201);
    const requestId = created.data.id;
    const url = `/api/stay-requests/${requestId}/review`;

    expect((await api.call('GET', `/api/properties/${propertyId}/stay-requests`, tenantToken)).status).toBe(403);
    expect((await api.call('PUT', url, tenantToken, { decision: 'approve' })).status).toBe(403);
    const listed = await api.call('GET', `/api/properties/${propertyId}/stay-requests`, adminToken);
    expect(listed.status).toBe(200);
    expect(listed.data.find((row: { id: number }) => row.id === requestId)).toMatchObject({
      status: 'pending', tenant_name: me.data.user.name,
    });
    expect((await api.call('PUT', url, adminToken, { decision: 'invalid' })).status).toBe(400);
    expect((await api.call('PUT', url, adminToken, { decision: 'approve', remark: 'Approved for review' })).status).toBe(200);
    expect((await api.call('PUT', url, adminToken, { decision: 'reject' })).status).toBe(409);

    const requests = await api.call('GET', '/api/tenant/requests', tenantToken);
    expect(requests.data.find((row: { id: number }) => row.id === requestId)).toMatchObject({
      status: 'approved', admin_remark: 'Approved for review',
    });
    const stayAfter = await api.call('GET', '/api/tenant/me', tenantToken);
    expect(stayAfter.data.bed_id).toBe(stayBefore.data.bed_id);
    expect(stayAfter.data.status).toBe(stayBefore.data.status);
  });

  it('prevents unrelated staff from listing or reviewing a request', async () => {
    const superadmin = (await api.signIn('superadmin@staydesk.in', 'SuperAdmin@123')).data.token;
    const createdAdmin = await api.call('POST', '/api/superadmin/admins', superadmin, {
      name: 'Unassigned reviewer', email: 'reviewer-test@example.invalid', password: 'TestPass123!',
    });
    expect(createdAdmin.status).toBe(201);
    const otherAdmin = (await api.signIn('reviewer-test@example.invalid', 'TestPass123!')).data.token;
    const me = await api.call('GET', '/api/auth/me', tenantToken);
    const propertyId = me.data.tenantDetails.property_id;
    const created = await api.call('POST', '/api/tenant/requests', tenantToken, {
      request_type: 'Visitor', title: 'Visitor', description: 'Visitor request',
    });
    expect((await api.call('GET', `/api/properties/${propertyId}/stay-requests`, otherAdmin)).status).toBe(403);
    expect((await api.call('PUT', `/api/stay-requests/${created.data.id}/review`, otherAdmin, { decision: 'reject' })).status).toBe(403);
    expect((await api.call('PUT', `/api/stay-requests/${created.data.id}/review`, adminToken, { decision: 'reject', remark: 'Not permitted' })).status).toBe(200);
    expect((await api.call('PUT', '/api/stay-requests/999999999/review', adminToken, { decision: 'approve' })).status).toBe(404);
  });
});

describe('profile editing', () => {
  it('updates only the caller and their active tenant record without changing email', async () => {
    const original = await api.call('GET', '/api/auth/me', tenantToken);
    const adminBefore = await api.call('GET', '/api/auth/me', adminToken);
    const update = await api.call('PUT', '/api/auth/profile', tenantToken, {
      name: 'Updated Resident', phone: '9876543210',
    });

    expect(update.status).toBe(200);
    const me = await api.call('GET', '/api/auth/me', tenantToken);
    expect(me.data.user).toMatchObject({ name: 'Updated Resident', phone: '9876543210', email: original.data.user.email });
    expect(me.data.tenantDetails).toMatchObject({ name: 'Updated Resident', phone: '9876543210' });
    expect((await api.call('GET', '/api/auth/me', adminToken)).data.user).toEqual(adminBefore.data.user);

    expect((await api.call('PUT', '/api/auth/profile', tenantToken, { name: '', phone: '1' })).status).toBe(400);
    expect((await api.call('PUT', '/api/auth/profile', tenantToken, {
      name: 'Updated Resident', phone: '1', email: 'changed@example.invalid',
    })).status).toBe(400);
    expect((await api.call('PUT', '/api/auth/profile', null, { name: 'Test', phone: '1' })).status).toBe(401);
    expect((await api.call('PUT', '/api/auth/profile', tenantToken, {
      name: original.data.user.name, phone: original.data.user.phone,
    })).status).toBe(200);
  });
});

describe('tenant invitation management', () => {
  it('limits creation, listing and revocation to staff with property access', async () => {
    const superadmin = (await api.signIn('superadmin@staydesk.in', 'SuperAdmin@123')).data.token;
    const me = await api.call('GET', '/api/auth/me', tenantToken);
    const propertyId = me.data.tenantDetails.property_id;
    const path = `/api/properties/${propertyId}/tenant-invitations`;
    expect((await api.call('POST', path, null)).status).toBe(401);
    expect((await api.call('POST', path, tenantToken)).status).toBe(403);
    expect((await api.call('GET', path, tenantToken)).status).toBe(403);
    expect((await api.call('POST', '/api/properties/999999999/tenant-invitations', superadmin)).status).toBe(404);
    const issued = await api.call('POST', path, adminToken);
    expect(issued.status).toBe(201);
    expect(issued.headers.get('cache-control')).toBe('no-store');
    expect(issued.data.code).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Date.parse(issued.data.expiresAt) - Date.now()).toBeGreaterThan(6.99 * 24 * 60 * 60 * 1000);
    expect(Date.parse(issued.data.expiresAt) - Date.now()).toBeLessThanOrEqual(7 * 24 * 60 * 60 * 1000);
    const listed = await api.call('GET', path, adminToken);
    expect(listed.status).toBe(200);
    expect(listed.data.find((item: { id: number }) => item.id === issued.data.id)).toBeDefined();
    expect(JSON.stringify(listed.data)).not.toContain(issued.data.code);
    expect(JSON.stringify(listed.data)).not.toContain('code_hash');
    expect((await api.call('POST', '/api/superadmin/admins', superadmin, {
      name: 'Unassigned invitation reviewer', email: 'invitation-test@example.invalid', password: 'TestPass123!',
    })).status).toBe(201);
    const unassigned = (await api.signIn('invitation-test@example.invalid', 'TestPass123!')).data.token;
    expect((await api.call('POST', path, unassigned)).status).toBe(403);
    expect((await api.call('GET', path, unassigned)).status).toBe(403);
    expect((await api.call('DELETE', `${path}/${issued.data.id}`, unassigned)).status).toBe(403);
    expect((await api.call('DELETE', `/api/properties/999999999/tenant-invitations/${issued.data.id}`, superadmin)).status).toBe(404);
    expect((await api.call('DELETE', `${path}/${issued.data.id}`, tenantToken)).status).toBe(403);
    expect((await api.call('DELETE', `${path}/999999999`, adminToken)).status).toBe(404);
    expect((await api.call('DELETE', `${path}/${issued.data.id}`, adminToken)).status).toBe(200);
    expect((await api.call('DELETE', `${path}/${issued.data.id}`, adminToken)).status).toBe(409);
    const audit = await api.call('GET', '/api/superadmin/audit-logs', superadmin);
    expect(audit.status).toBe(200);
    expect(JSON.stringify(audit.data)).toContain('CREATE_TENANT_INVITATION');
    expect(JSON.stringify(audit.data)).toContain('REVOKE_TENANT_INVITATION');
    expect(JSON.stringify(audit.data)).not.toContain(issued.data.code);
  });
});

describe('tenant application queue', () => {
  it('is unavailable without email delivery and guarded for staff', async () => {
    const me = await api.call('GET', '/api/auth/me', tenantToken);
    const propertyId = me.data.tenantDetails.property_id;
    const base = `/api/properties/${propertyId}/tenant-applications`;
    const body = { code: 'x'.repeat(43), name: 'A', phone: '9000000001', email: 'a@example.test', password: 'Passw0rd!', idType: 'Aadhaar', idDetail: '1234' };
    expect((await api.call('POST', '/api/public/tenant-applications', null, body)).status).toBe(503);
    expect((await api.call('POST', '/api/public/tenant-applications/resend-verification', null, { email: 'a@example.test' })).status).toBe(503);
    expect((await api.call('POST', '/api/public/tenant-applications/verify-email', null, { code: '1.' + 'a'.repeat(43) })).status).toBe(400);
    expect((await api.call('GET', base, tenantToken)).status).toBe(403);
    expect((await api.call('GET', base, adminToken)).data).toEqual([]);
    const approval = { roomId: 1, bedId: 1, rent: 5000, deposit: 0, joinedDate: '2030-01-01' };
    expect((await api.call('POST', `${base}/999999/approve`, tenantToken, approval)).status).toBe(403);
    expect((await api.call('POST', `${base}/999999/approve`, adminToken, { roomId: 1 })).status).toBe(400);
    expect((await api.call('POST', `${base}/999999/approve`, adminToken, approval)).status).toBe(404);
    expect((await api.call('POST', `${base}/999999/verify-identity`, adminToken)).status).toBe(404);
    expect((await api.call('POST', `${base}/999999/reject`, adminToken, {})).status).toBe(404);
  });
});

describe('platform operator realm', () => {
  it('keeps operator and user credentials separate and records review-only decisions', async () => {
    const superadmin = (await api.signIn('superadmin@staydesk.in', 'SuperAdmin@123')).data.token;
    expect((await api.call('POST', '/api/operator/sign-in', null, { email: 'superadmin@staydesk.in', password: 'SuperAdmin@123' })).status).toBe(401);
    expect((await api.call('POST', '/api/operator/sign-in', null, { email: 'operator@staydesk.in', password: 'wrong' })).status).toBe(401);
    expect((await api.signIn('operator@staydesk.in', 'Operator@123')).status).toBe(401);
    const signedIn = await api.call('POST', '/api/operator/sign-in', null, { email: 'operator@staydesk.in', password: 'Operator@123' });
    expect(signedIn.status).toBe(200);
    const operator = signedIn.data.token;

    for (const token of [null, superadmin, adminToken, tenantToken]) {
      expect((await api.call('GET', '/api/operator/overview', token)).status).toBe(401);
    }
    expect((await api.call('GET', '/api/properties', operator)).status).toBe(403);
    const overview = await api.call('GET', '/api/operator/overview', operator);
    expect(overview.status).toBe(200);
    expect(overview.data.totals.properties).toBeGreaterThan(0);
    expect(JSON.stringify(overview.data)).not.toMatch(/email|phone|password/i);

    expect((await api.call('POST', '/api/superadmin/app-deletion-requests', adminToken, {})).status).toBe(403);
    const created = await api.call('POST', '/api/superadmin/app-deletion-requests', superadmin, { reason: 'Closing the business' });
    expect(created.status).toBe(201);
    expect((await api.call('POST', '/api/superadmin/app-deletion-requests', superadmin, {})).status).toBe(409);
    expect((await api.call('GET', '/api/operator/app-deletion-requests', operator)).data[0]).toMatchObject({ id: created.data.id, status: 'pending' });
    const review = `/api/operator/app-deletion-requests/${created.data.id}/review`;
    expect((await api.call('PUT', review, superadmin, { decision: 'approve' })).status).toBe(401);
    expect((await api.call('PUT', review, operator, { decision: 'maybe' })).status).toBe(400);
    expect((await api.call('PUT', review, operator, { decision: 'approve', note: 'Reviewed only' })).status).toBe(200);
    expect((await api.call('PUT', review, operator, { decision: 'reject' })).status).toBe(409);
    expect((await api.call('PUT', '/api/operator/app-deletion-requests/999999/review', operator, { decision: 'approve' })).status).toBe(404);
    expect((await api.call('GET', '/api/superadmin/app-deletion-requests', superadmin)).data[0].status).toBe('approved');
    expect((await api.call('GET', '/api/properties', superadmin)).status).toBe(200);
  });
});

describe('device tokens and password recovery', () => {
  it('stores push tokens per user and hides account existence on forgot-password', async () => {
    const token = 'ExponentPushToken[abcdefghij]';
    expect((await api.call('POST', '/api/auth/push-token', null, { token, platform: 'android' })).status).toBe(401);
    expect((await api.call('POST', '/api/auth/push-token', tenantToken, { token: 'x', platform: 'android' })).status).toBe(400);
    expect((await api.call('POST', '/api/auth/push-token', tenantToken, { token, platform: 'android' })).status).toBe(200);
    expect((await api.call('DELETE', '/api/auth/push-token', tenantToken, { token })).status).toBe(200);
    expect((await api.call('POST', '/api/auth/forgot-password', null, { email: 'not-an-email' })).status).toBe(400);
    expect((await api.call('POST', '/api/auth/forgot-password', null, { email: 'arun@staydesk.in' })).status).toBe(503);
    expect((await api.call('POST', '/api/auth/reset-password', null, { email: 'arun@staydesk.in', code: '00000000', newPassword: 'NewPass123' })).status).toBe(400);
    expect((await api.call('GET', '/api/backup/export?propertyId=abc', adminToken)).status).toBe(400);
  });
});

describe('account-deletion requests', () => {
  it('allows tenants and admins to request review, without deleting their accounts', async () => {
    const superadmin = (await api.signIn('superadmin@staydesk.in', 'SuperAdmin@123')).data.token;
    expect((await api.call('POST', '/api/auth/deletion-requests', null, {})).status).toBe(401);
    expect((await api.call('POST', '/api/auth/deletion-requests', superadmin, {})).status).toBe(403);
    expect((await api.call('POST', '/api/auth/deletion-requests', tenantToken, { reason: 'x'.repeat(1001) })).status).toBe(400);

    const tenantRequest = await api.call('POST', '/api/auth/deletion-requests', tenantToken, { reason: 'Please review' });
    const adminRequest = await api.call('POST', '/api/auth/deletion-requests', adminToken, {});
    expect(tenantRequest.status).toBe(201);
    expect(adminRequest.status).toBe(201);
    expect((await api.call('POST', '/api/auth/deletion-requests', tenantToken, {})).status).toBe(409);
    expect((await api.call('GET', '/api/superadmin/deletion-requests', adminToken)).status).toBe(403);
    expect((await api.call('PUT', `/api/superadmin/deletion-requests/${tenantRequest.data.id}/review`, tenantToken, { decision: 'approve' })).status).toBe(403);

    const tenantHistory = await api.call('GET', '/api/auth/deletion-requests', tenantToken);
    expect(tenantHistory.data).toHaveLength(1);
    expect(tenantHistory.data[0]).toMatchObject({ id: tenantRequest.data.id, status: 'pending', reason: 'Please review' });
    const adminHistory = await api.call('GET', '/api/auth/deletion-requests', adminToken);
    expect(adminHistory.data).toHaveLength(1);
    expect(adminHistory.data[0].id).toBe(adminRequest.data.id);
    const queue = await api.call('GET', '/api/superadmin/deletion-requests', superadmin);
    expect(queue.data.map((item: { id: number }) => item.id)).toEqual(expect.arrayContaining([tenantRequest.data.id, adminRequest.data.id]));

    const reviewPath = `/api/superadmin/deletion-requests/${tenantRequest.data.id}/review`;
    expect((await api.call('PUT', reviewPath, superadmin, { decision: 'invalid' })).status).toBe(400);
    expect((await api.call('PUT', reviewPath, superadmin, { decision: 'approve', note: 'Reviewed only' })).status).toBe(200);
    expect((await api.call('PUT', reviewPath, superadmin, { decision: 'reject' })).status).toBe(409);
    expect((await api.call('PUT', '/api/superadmin/deletion-requests/999999999/review', superadmin, { decision: 'approve' })).status).toBe(404);
    expect((await api.call('GET', '/api/auth/deletion-requests', tenantToken)).data[0]).toMatchObject({
      status: 'approved', review_note: 'Reviewed only',
    });
    expect((await api.call('GET', '/api/auth/me', tenantToken)).status).toBe(200);
    expect((await api.call('GET', '/api/auth/me', adminToken)).status).toBe(200);
    const resubmissions = await Promise.all([
      api.call('POST', '/api/auth/deletion-requests', tenantToken, {}),
      api.call('POST', '/api/auth/deletion-requests', tenantToken, {}),
    ]);
    expect(resubmissions.map((response) => response.status).sort()).toEqual([201, 409]);
    expect((await api.call('PUT', `/api/superadmin/deletion-requests/${adminRequest.data.id}/review`, superadmin, { decision: 'reject' })).status).toBe(200);
    expect((await api.call('GET', '/api/auth/deletion-requests', adminToken)).data[0].status).toBe('rejected');
  });
});

describe('idempotency keys', () => {
  const payment = (ref: string) => ({ amount: 650, ref });

  it('replays the stored response for the same key and request', async () => {
    const key = 'idem-key-replay-1';
    const first = await api.call('POST', '/api/tenant/payments', tenantToken, payment('UTR-IDEM-1'), idemHeaders(key));
    expect(first.status).toBe(201);
    expect(first.headers.get('idempotent-replay')).toBeNull();

    const second = await api.call('POST', '/api/v1/tenant/payments', tenantToken, payment('UTR-IDEM-1'), idemHeaders(key));
    expect(second.status).toBe(201);
    expect(second.headers.get('idempotent-replay')).toBe('true');
    expect(second.data.id).toBe(first.data.id);

    const list = (await api.call('GET', '/api/tenant/payments', tenantToken)).data;
    const rows: any[] = Array.isArray(list) ? list : list.items ?? list.data;
    expect(rows.filter((row) => row.ref === 'UTR-IDEM-1' || row.id === first.data.id)).toHaveLength(1);
  });

  it('rejects the same key for a different request with 422', async () => {
    const key = 'idem-key-reuse-1';
    expect((await api.call('POST', '/api/tenant/payments', tenantToken, payment('UTR-IDEM-2'), idemHeaders(key))).status).toBe(201);
    const reused = await api.call('POST', '/api/tenant/payments', tenantToken, payment('UTR-IDEM-3'), idemHeaders(key));
    expect(reused.status).toBe(422);
    expect(reused.data.code).toBe('idempotency_key_reused');
    expect(reused.data.error).toBe('Idempotency-Key was already used with a different request');
  });

  it('validates the key format and still requires authentication', async () => {
    const bad = await api.call('POST', '/api/tenant/payments', tenantToken, payment('UTR-IDEM-4'), idemHeaders('short'));
    expect(bad.status).toBe(400);

    const anonymous = await api.call('POST', '/api/tenant/payments', null, payment('UTR-IDEM-5'), idemHeaders('idem-key-anon-1'));
    expect(anonymous.status).toBe(401);
  });

  it('rejects amounts with more than two decimals', async () => {
    const res = await api.call('POST', '/api/tenant/payments', tenantToken, { amount: 10.555, ref: 'UTR-DEC-1' });
    expect(res.status).toBe(400);
  });
});
