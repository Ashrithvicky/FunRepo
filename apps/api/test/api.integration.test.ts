import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

interface ApiResult {
  status: number;
  // Response bodies are intentionally untyped JSON in this black-box test.
  data: any;
  headers: Headers;
}

let server: ChildProcess;
let tempDir: string;
let baseUrl: string;

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.listen(0, () => {
      const address = probe.address();
      probe.close(() => (address && typeof address === 'object' ? resolve(address.port) : reject(new Error('no port'))));
    });
  });
}

async function call(method: string, path: string, token?: string | null, body?: unknown): Promise<ApiResult> {
  const response = await fetch(baseUrl + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    // Binary responses (xlsx) have no JSON body.
  }
  return { status: response.status, data, headers: response.headers };
}

const signIn = (email: string, password: string) => call('POST', '/api/auth/sign-in', null, { email, password });

beforeAll(async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'staydesk-api-'));
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['--experimental-strip-types', 'apps/api/index.ts'], {
    env: {
      ...process.env,
      NODE_ENV: 'development',
      PORT: String(port),
      JWT_SECRET: 'integration-test-secret-0123456789abcdef',
      DB_PATH: join(tempDir, 'api.db'),
      SEED_DEMO_DATA: 'true',
      AUTH_MAX_FAILED_ATTEMPTS: '5',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverOutput = '';
  server.stdout?.on('data', (chunk) => (serverOutput += chunk));
  server.stderr?.on('data', (chunk) => (serverOutput += chunk));

  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      if ((await fetch(`${baseUrl}/api/health`)).ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`API server did not start:\n${serverOutput}`);
}, 30_000);

afterAll(async () => {
  server?.kill();
  await new Promise((resolve) => setTimeout(resolve, 300));
  rmSync(tempDir, { recursive: true, force: true });
});

describe('API authorization', () => {
  it('keeps staff-only property data away from tenants but lets them read notices', async () => {
    const tenant = await signIn('arun@staydesk.in', 'Tenant@123');
    const propertyId = tenant.data.user.propertyIds[0];

    for (const resource of ['tenants', 'payments', 'expenses', 'reminders', 'reports/summary', 'complaints', 'rooms']) {
      expect((await call('GET', `/api/properties/${propertyId}/${resource}`, tenant.data.token)).status).toBe(403);
    }
    expect((await call('GET', `/api/properties/${propertyId}/notices`, tenant.data.token)).status).toBe(200);
  });

  it('limits receipts to the tenant who made the payment', async () => {
    const tenant = await signIn('arun@staydesk.in', 'Tenant@123');
    const admin = await signIn('admin@staydesk.in', 'Admin@123');
    const propertyId = tenant.data.user.propertyIds[0];
    const own = (await call('GET', '/api/tenant/payments', tenant.data.token)).data;
    const ownIds = new Set(own.map((payment: { id: number }) => payment.id));
    const everyone = (await call('GET', `/api/properties/${propertyId}/payments`, admin.data.token)).data;
    const other = everyone.find((payment: { id: number }) => !ownIds.has(payment.id));

    expect((await call('GET', `/api/payments/${own[0].id}/receipt`, tenant.data.token)).status).toBe(200);
    const inaccessible = await call('GET', `/api/payments/${other.id}/receipt`, tenant.data.token);
    const missing = await call('GET', '/api/payments/999999999/receipt', tenant.data.token);
    expect(inaccessible.status).toBe(404);
    expect(inaccessible.data.error).toBe(missing.data.error);
  });

  it('rejects repeated or structured tenant search parameters', async () => {
    const admin = await signIn('admin@staydesk.in', 'Admin@123');
    const propertyId = admin.data.user.propertyIds[0];
    for (const query of ['q=a&q=b', 'q[x]=a']) {
      const response = await call('GET', `/api/properties/${propertyId}/tenants?${query}`, admin.data.token);
      expect(response.status).toBe(400);
      expect(response.data.error).toBe('q must be a single string');
    }
    expect((await call('GET', `/api/properties/${propertyId}/tenants?q=arun`, admin.data.token)).status).toBe(200);
  });

  it('returns a not-found error rather than a database error for writes to a missing property', async () => {
    const superadmin = await signIn('superadmin@staydesk.in', 'SuperAdmin@123');
    const admin = await signIn('admin@staydesk.in', 'Admin@123');
    const cases: Array<[string, unknown]> = [
      ['rooms', { roomNumber: 'test', capacity: 1 }],
      ['expenses', { category: 'test', amount: 10, date: '2026-01-01', note: 'test' }],
      ['notices', { title: 'test', message: 'test' }],
    ];
    for (const [resource, body] of cases) {
      const url = `/api/properties/999999999/${resource}`;
      const response = await call('POST', url, superadmin.data.token, body);
      expect(response.status).toBe(404);
      expect(response.data.error).toBe('Property not found');
      expect((await call('POST', url, admin.data.token, body)).status).toBe(403);
    }
  });

  it('validates identifiers and billing periods', async () => {
    const superadmin = await signIn('superadmin@staydesk.in', 'SuperAdmin@123');
    const admin = await signIn('admin@staydesk.in', 'Admin@123');
    const propertyId = admin.data.user.propertyIds[0];

    expect((await call('GET', '/api/properties/abc/rooms', superadmin.data.token)).status).toBe(400);
    expect((await call('GET', `/api/properties/${propertyId}/payments?period=2026-13`, admin.data.token)).status).toBe(400);
    expect((await call('GET', `/api/properties/${propertyId}/payments?period=2026-01`, admin.data.token)).status).toBe(200);
  });

  it('turns an unknown API path and malformed JSON into JSON errors', async () => {
    const unknown = await call('GET', '/api/not-a-route');
    expect(unknown.status).toBe(404);
    expect(unknown.data).toEqual({ error: 'API endpoint not found' });

    const malformed = await fetch(`${baseUrl}/api/auth/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email":',
    });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toEqual({ error: 'Request body must be valid JSON' });
  });

  it('enforces admin permission flags on the server', async () => {
    const superadmin = await signIn('superadmin@staydesk.in', 'SuperAdmin@123');
    const admin = await signIn('admin@staydesk.in', 'Admin@123');
    const propertyId = admin.data.user.propertyIds[0];
    const setPermissions = (permissions: Record<string, boolean>) =>
      call('PUT', `/api/superadmin/admins/${admin.data.user.id}`, superadmin.data.token, { permissions });

    await setPermissions({ canEditRentDeposit: false, canDeleteRecords: false, canExportBackup: false });
    const expense = await call('POST', `/api/properties/${propertyId}/expenses`, admin.data.token, {
      category: 'Test', amount: 10, date: '2026-01-01', note: 'permission check',
    });
    expect(expense.status).toBe(201);
    expect((await call('DELETE', `/api/expenses/${expense.data.id}`, admin.data.token)).status).toBe(403);
    expect((await call('GET', '/api/backup/export', admin.data.token)).status).toBe(403);

    const tenants = (await call('GET', `/api/properties/${propertyId}/tenants?status=active`, admin.data.token)).data;
    const tenant = tenants[0];
    const update = (rent: number) =>
      call('PUT', `/api/tenants/${tenant.id}`, admin.data.token, {
        name: tenant.name, phone: tenant.phone, email: tenant.email || '', rent, deposit: tenant.deposit,
        emergency_name: 'Contact', emergency_phone: '9999999999',
      });
    expect((await update(tenant.rent + 1)).status).toBe(403);
    expect((await update(tenant.rent)).status).toBe(200);

    await setPermissions({ canEditRentDeposit: true, canDeleteRecords: true, canExportBackup: true });
    expect((await call('DELETE', `/api/expenses/${expense.data.id}`, admin.data.token)).status).toBe(200);
    expect((await call('GET', '/api/backup/export', admin.data.token)).status).toBe(200);
  });
});

describe('tenant lifecycle', () => {
  it('blocks a checked-out tenant and revokes live sessions at checkout', async () => {
    const admin = await signIn('admin@staydesk.in', 'Admin@123');
    const propertyId = admin.data.user.propertyIds[0];

    expect((await signIn('former@staydesk.in', 'Tenant@123')).status).toBe(403);

    const rooms = (await call('GET', `/api/properties/${propertyId}/rooms`, admin.data.token)).data;
    const room = rooms.find((candidate: { beds: Array<{ tenant_id: number | null }> }) => candidate.beds.some((bed) => !bed.tenant_id));
    const bed = room.beds.find((candidate: { tenant_id: number | null }) => !candidate.tenant_id);
    const created = await call('POST', `/api/properties/${propertyId}/tenants`, admin.data.token, {
      name: 'Lifecycle Tenant', phone: '9000022222', email: 'lifecycle@example.test', roomId: room.id, bedId: bed.id,
      rent: 5000, deposit: 0, joinedDate: '2026-12-01', createPortalAccount: true,
    });
    expect(created.status).toBe(201);
    expect(created.data.temporaryPassword).toEqual(expect.any(String));
    expect((await signIn('lifecycle@example.test', 'Tenant@123')).status).toBe(401);

    const session = await signIn('lifecycle@example.test', created.data.temporaryPassword);
    expect(session.status).toBe(200);
    expect((await call('GET', '/api/tenant/me', session.data.token)).status).toBe(200);

    await call('POST', `/api/tenants/${created.data.id}/checkout`, admin.data.token, {});
    expect((await call('GET', '/api/tenant/me', session.data.token)).status).toBe(403);
    expect((await call('POST', '/api/tenant/complaints', session.data.token, { title: 'a', description: 'b' })).status).toBe(403);
  });
});

describe('sign-in protection and passwords', () => {
  it('locks an account after repeated failures without affecting other accounts', async () => {
    for (let attempt = 0; attempt < 5; attempt++) {
      expect((await signIn('priya@staydesk.in', 'wrong-password')).status).toBe(401);
    }
    const locked = await signIn('priya@staydesk.in', 'Tenant@123');
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get('retry-after'))).toBeGreaterThan(0);

    expect((await signIn('vikram@staydesk.in', 'Tenant@123')).status).toBe(200);
  });

  it('changes a password, signs out other sessions, and keeps the current one alive', async () => {
    const first = await signIn('meena@staydesk.in', 'Tenant@123');
    const second = await signIn('meena@staydesk.in', 'Tenant@123');

    expect((await call('POST', '/api/auth/change-password', first.data.token, {
      currentPassword: 'not-the-password', newPassword: 'Another1pass',
    })).status).toBe(400);
    expect((await call('POST', '/api/auth/change-password', first.data.token, {
      currentPassword: 'Tenant@123', newPassword: 'short',
    })).status).toBe(400);

    const changed = await call('POST', '/api/auth/change-password', first.data.token, {
      currentPassword: 'Tenant@123', newPassword: 'Another1pass',
    });
    expect(changed.status).toBe(200);
    expect((await call('GET', '/api/tenant/me', changed.data.token)).status).toBe(200);
    expect((await call('GET', '/api/tenant/me', second.data.token)).status).toBe(401);
    expect((await signIn('meena@staydesk.in', 'Tenant@123')).status).toBe(401);
    expect((await signIn('meena@staydesk.in', 'Another1pass')).status).toBe(200);
  });

  it('lets staff reset a tenant password with a one-time temporary password', async () => {
    const admin = await signIn('admin@staydesk.in', 'Admin@123');
    const propertyId = admin.data.user.propertyIds[0];
    const tenants = (await call('GET', `/api/properties/${propertyId}/tenants?status=active`, admin.data.token)).data;
    const target = tenants.find((tenant: { email: string }) => tenant.email === 'karthik@staydesk.in');
    const live = await signIn('karthik@staydesk.in', 'Tenant@123');

    const reset = await call('POST', `/api/tenants/${target.id}/reset-password`, admin.data.token);
    expect(reset.status).toBe(200);
    expect((await call('GET', '/api/tenant/me', live.data.token)).status).toBe(401);
    expect((await signIn('karthik@staydesk.in', 'Tenant@123')).status).toBe(401);
    expect((await signIn('karthik@staydesk.in', reset.data.temporaryPassword)).status).toBe(200);

    const tenant = await signIn('naveen@staydesk.in', 'Tenant@123');
    expect((await call('POST', `/api/tenants/${target.id}/reset-password`, tenant.data.token)).status).toBe(403);
  });
});

describe('tenant payment submission', () => {
  it('holds a submitted payment for review, then issues a receipt on approval', async () => {
    const tenant = await signIn('arun@staydesk.in', 'Tenant@123');
    const admin = await signIn('admin@staydesk.in', 'Admin@123');
    const propertyId = tenant.data.user.propertyIds[0];
    const before = (await call('GET', '/api/tenant/me', tenant.data.token)).data;

    expect((await call('POST', '/api/tenant/payments', tenant.data.token, { amount: -5, ref: 'UTR-NEG' })).status).toBe(400);

    const submitted = await call('POST', '/api/tenant/payments', tenant.data.token, {
      amount: 500, ref: 'UTR-INTEGRATION-1', method: 'UPI',
    });
    expect(submitted.status).toBe(201);
    expect(submitted.data.status).toBe('pending');
    expect((await call('POST', '/api/tenant/payments', tenant.data.token, { amount: 500, ref: 'utr-integration-1' })).status).toBe(409);

    const during = (await call('GET', '/api/tenant/me', tenant.data.token)).data;
    expect(during.currentMonthPaid).toBe(before.currentMonthPaid);
    expect((await call('GET', `/api/payments/${submitted.data.id}/receipt`, tenant.data.token)).status).toBe(404);
    expect((await call('PUT', `/api/payments/${submitted.data.id}/review`, tenant.data.token, { decision: 'approve' })).status).toBe(403);

    const approved = await call('PUT', `/api/payments/${submitted.data.id}/review`, admin.data.token, { decision: 'approve', note: 'Verified' });
    expect(approved.status).toBe(200);
    expect(approved.data.receipt_no).toMatch(/^SD-\d{4}-\d{3}$/);
    expect((await call('PUT', `/api/payments/${submitted.data.id}/review`, admin.data.token, { decision: 'approve' })).status).toBe(409);

    const after = (await call('GET', '/api/tenant/me', tenant.data.token)).data;
    expect(after.currentMonthPaid).toBe(before.currentMonthPaid + 500);
    expect((await call('GET', `/api/payments/${submitted.data.id}/receipt`, tenant.data.token)).status).toBe(200);
    expect(propertyId).toBeGreaterThan(0);
  });

  it('keeps a rejected payment out of the totals', async () => {
    const tenant = await signIn('vikram@staydesk.in', 'Tenant@123');
    const admin = await signIn('admin@staydesk.in', 'Admin@123');
    const before = (await call('GET', '/api/tenant/me', tenant.data.token)).data;

    const submitted = await call('POST', '/api/tenant/payments', tenant.data.token, { amount: 700, ref: 'UTR-INTEGRATION-2' });
    expect((await call('PUT', `/api/payments/${submitted.data.id}/review`, admin.data.token, { decision: 'reject', note: 'No credit found' })).status).toBe(200);

    const after = (await call('GET', '/api/tenant/me', tenant.data.token)).data;
    expect(after.currentMonthPaid).toBe(before.currentMonthPaid);
  });

  it('lets staff record a verified payment directly', async () => {
    const admin = await signIn('admin@staydesk.in', 'Admin@123');
    const propertyId = admin.data.user.propertyIds[0];
    const tenants = (await call('GET', `/api/properties/${propertyId}/tenants?status=active`, admin.data.token)).data;

    const recorded = await call('POST', `/api/properties/${propertyId}/payments`, admin.data.token, {
      tenantId: tenants[0].id, period: '2026-12', amount: 1000, method: 'Cash', ref: 'CASH-INTEGRATION-1',
    });
    expect(recorded.status).toBe(201);
    expect(recorded.data.receipt_no).toMatch(/^SD-\d{4}-\d{3}$/);
    expect((await call('POST', `/api/properties/${propertyId}/payments`, admin.data.token, {
      tenantId: 999999, period: '2026-12', amount: 1000, method: 'Cash', ref: 'CASH-INTEGRATION-2',
    })).status).toBe(404);
  });
});
