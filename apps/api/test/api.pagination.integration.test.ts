import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApi, type TestApi } from './helpers/server.ts';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let api: TestApi;
let adminToken: string;
let superToken: string;
let propertyId: number;

beforeAll(async () => {
  api = await startTestApi();
  const admin = await api.signIn('admin@staydesk.in', 'Admin@123');
  adminToken = admin.data.token;
  propertyId = admin.data.user.propertyIds[0];
  superToken = (await api.signIn('superadmin@staydesk.in', 'SuperAdmin@123')).data.token;
}, 30_000);

afterAll(async () => {
  await api?.stop();
});

async function pageThrough(resource: string, size = 2): Promise<{ ids: number[]; pages: number }> {
  const ids: number[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const query: string = `limit=${size}${cursor ? `&cursor=${cursor}` : ''}`;
    const res = await api.call('GET', `/api/properties/${propertyId}/${resource}?${query}`, adminToken);
    expect(res.status).toBe(200);
    expect(res.data.items.length).toBeLessThanOrEqual(size);
    ids.push(...res.data.items.map((item: { id: number }) => item.id));
    cursor = res.data.nextCursor;
    expect(res.data.hasMore).toBe(cursor !== null);
    pages += 1;
  } while (cursor && pages < 100);
  return { ids, pages };
}

describe('cursor pagination', () => {
  for (const resource of ['payments', 'tenants', 'expenses', 'complaints']) {
    it(`pages through ${resource} without duplicates or omissions`, async () => {
      const legacy = await api.call('GET', `/api/properties/${propertyId}/${resource}`, adminToken);
      expect(Array.isArray(legacy.data)).toBe(true);
      const { ids, pages } = await pageThrough(resource, legacy.data.length > 2 ? 2 : 1);

      expect(new Set(ids).size).toBe(ids.length);
      expect([...ids].sort((a, b) => a - b)).toEqual(legacy.data.map((row: { id: number }) => row.id).sort((a: number, b: number) => a - b));
      expect(ids).toEqual([...ids].sort((a, b) => a - b));
      expect(pages).toBeGreaterThan(legacy.data.length > 1 ? 1 : 0);
    });
  }

  it('keeps the tenant filters and search working while paginating', async () => {
    const legacy = await api.call('GET', `/api/properties/${propertyId}/tenants?status=active&q=arun`, adminToken);
    const paged = await api.call('GET', `/api/properties/${propertyId}/tenants?status=active&q=arun&limit=5`, adminToken);
    expect(legacy.data.length).toBeGreaterThan(0);
    expect(paged.data.items.map((t: { id: number }) => t.id).sort()).toEqual(legacy.data.map((t: { id: number }) => t.id).sort());
    expect(paged.data.hasMore).toBe(false);
  });

  it('rejects invalid limits, timestamps and cursors', async () => {
    const base = `/api/properties/${propertyId}/payments`;
    for (const bad of ['limit=0', 'limit=201', 'limit=abc', 'updated_since=yesterday', 'cursor=garbage']) {
      expect((await api.call('GET', `${base}?${bad}`, adminToken)).status).toBe(400);
    }

    const first = await api.call('GET', `${base}?limit=1`, adminToken);
    const cursor: string = first.data.nextCursor;
    const [payload, signature] = cursor.split('.');
    const flipped = `${payload}.${signature.slice(0, -2)}${signature.endsWith('AA') ? 'BB' : 'AA'}`;
    const tampered = await api.call('GET', `${base}?limit=1&cursor=${flipped}`, adminToken);
    expect(tampered.status).toBe(400);
    expect(tampered.data).toMatchObject({ error: 'Invalid cursor' });

    // Valid signature, but issued for another list.
    const other = await api.call('GET', `/api/properties/${propertyId}/expenses?limit=1&cursor=${cursor}`, adminToken);
    expect(other.status).toBe(400);
    expect(other.data).toMatchObject({ error: 'Invalid cursor' });
    // ...or for different filters.
    expect((await api.call('GET', `${base}?limit=1&period=2026-01&cursor=${cursor}`, adminToken)).status).toBe(400);
  });

  it('returns only rows changed after updated_since', async () => {
    const base = `/api/properties/${propertyId}/tenants`;
    const all = (await api.call('GET', `${base}?updated_since=1970-01-01T00:00:00Z&limit=200`, adminToken)).data.items;
    expect(all.length).toBeGreaterThan(1);
    const watermark = all[all.length - 1].updated_at;
    expect((await api.call('GET', `${base}?updated_since=${encodeURIComponent(watermark)}`, adminToken)).data.items).toEqual([]);

    const tenant = all[0];
    const update = await api.call('PUT', `/api/tenants/${tenant.id}`, adminToken, {
      name: `${tenant.name} Edited`,
      phone: tenant.phone,
      email: tenant.email || '',
      rent: tenant.rent,
      deposit: tenant.deposit,
      emergency_name: 'Contact',
      emergency_phone: '9999999999',
    });
    expect(update.status).toBe(200);

    const changed = await api.call('GET', `${base}?updated_since=${encodeURIComponent(watermark)}`, adminToken);
    expect(changed.data.items.map((t: { id: number }) => t.id)).toEqual([tenant.id]);
    expect(changed.data.items[0].updated_at > watermark).toBe(true);
  });

  it('exposes UUID-shaped public ids read-only', async () => {
    for (const resource of ['tenants', 'payments', 'expenses', 'complaints']) {
      const rows = (await api.call('GET', `/api/properties/${propertyId}/${resource}`, adminToken)).data;
      for (const row of rows) expect(row.public_id).toMatch(UUID_V4);
      expect(new Set(rows.map((row: { public_id: string }) => row.public_id)).size).toBe(rows.length);
    }
    const rooms = (await api.call('GET', `/api/properties/${propertyId}/rooms`, adminToken)).data;
    expect(rooms[0].public_id).toMatch(UUID_V4);
  });
});

describe('audit log viewer', () => {
  it('is restricted to superadmins', async () => {
    expect((await api.call('GET', '/api/superadmin/audit-logs', adminToken)).status).toBe(403);
    const tenant = await api.signIn('arun@staydesk.in', 'Tenant@123');
    expect((await api.call('GET', '/api/superadmin/audit-logs', tenant.data.token)).status).toBe(403);
    expect((await api.call('GET', '/api/superadmin/audit-logs')).status).toBe(401);
  });

  it('pages newest first, filters, and audits its own use without leaking secrets', async () => {
    const first = await api.call('GET', '/api/superadmin/audit-logs?limit=2', superToken);
    expect(first.status).toBe(200);
    expect(first.data.items).toHaveLength(2);
    expect(first.data.hasMore).toBe(true);
    expect(first.data.items[0].id).toBeGreaterThan(first.data.items[1].id);
    expect(JSON.stringify(first.data)).not.toMatch(/password|\$2[aby]\$/i);

    const second = await api.call('GET', `/api/superadmin/audit-logs?limit=2&cursor=${first.data.nextCursor}`, superToken);
    expect(second.data.items[0].id).toBeLessThan(first.data.items[1].id);

    const viewed = await api.call('GET', '/api/superadmin/audit-logs?action=VIEW_AUDIT_LOG', superToken);
    expect(viewed.data.items.length).toBeGreaterThan(0);
    expect(viewed.data.items.every((entry: { action: string }) => entry.action === 'VIEW_AUDIT_LOG')).toBe(true);
    expect(viewed.data.items[0]).toMatchObject({ user_email: 'superadmin@staydesk.in', user_role: 'superadmin' });

    const userId = viewed.data.items[0].user_id;
    const byUser = await api.call('GET', `/api/superadmin/audit-logs?userId=${userId}&from=2000-01-01&to=2999-12-31`, superToken);
    expect(byUser.data.items.every((entry: { user_id: number }) => entry.user_id === userId)).toBe(true);
    const none = await api.call('GET', '/api/superadmin/audit-logs?to=2000-01-01', superToken);
    expect(none.data.items).toEqual([]);

    expect((await api.call('GET', '/api/superadmin/audit-logs?limit=500', superToken)).status).toBe(400);
    expect((await api.call('GET', '/api/superadmin/audit-logs?from=nope', superToken)).status).toBe(400);
    expect((await api.call('GET', '/api/superadmin/audit-logs?cursor=x.y', superToken)).status).toBe(400);
    // A cursor is bound to the filters it was issued for.
    expect((await api.call('GET', `/api/superadmin/audit-logs?limit=2&action=LOGIN&cursor=${first.data.nextCursor}`, superToken)).status).toBe(400);
  });
});
