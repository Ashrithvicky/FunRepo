import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { getAuditLogs } from '../audit.ts';
import {
  buildPage,
  decodeCursor,
  encodeCursor,
  escapeLike,
  parsePageQuery,
  resolvePageRequest,
} from '../http/pagination.ts';
import { migratePublicIds, migrateUpdatedAt } from '../migrations.ts';
import { getPropertyComplaints, getPropertyExpenses, getPropertyPayments, getPropertyTenants } from '../queries.ts';

const SECRET = 'unit-test-secret-0123456789abcdef0123';

// vite cannot resolve the node:sqlite builtin through an import statement.
const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
type DatabaseSync = InstanceType<typeof DatabaseSync>;

describe('pagination helpers', () => {
  it('signs, verifies and rejects tampered or foreign cursors', () => {
    const cursor = encodeCursor(SECRET, 'scope-a', [42]);
    expect(cursor).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(decodeCursor(SECRET, cursor, 'scope-a')).toEqual([42]);
    expect(decodeCursor(SECRET, cursor, 'scope-b')).toBeNull();
    expect(decodeCursor('another-secret-0123456789abcdef0123', cursor, 'scope-a')).toBeNull();

    const [payload, signature] = cursor.split('.');
    const forged = Buffer.from(JSON.stringify({ s: 'scope-a', p: [1] })).toString('base64url');
    expect(decodeCursor(SECRET, `${forged}.${signature}`, 'scope-a')).toBeNull();
    expect(decodeCursor(SECRET, `${payload}.`, 'scope-a')).toBeNull();
    expect(decodeCursor(SECRET, 'nonsense', 'scope-a')).toBeNull();
  });

  it('enforces limit bounds and timestamp format', () => {
    expect(parsePageQuery({})).toEqual({ paginated: false });
    expect(parsePageQuery({ cursor: 'x' })).toMatchObject({ paginated: true, limit: 50 });
    expect(parsePageQuery({ limit: '1' })).toMatchObject({ limit: 1 });
    expect(parsePageQuery({ limit: '200' })).toMatchObject({ limit: 200 });
    for (const limit of ['0', '201', '-1', '1.5', 'x', '']) expect(parsePageQuery({ limit })).toHaveProperty('error');
    expect(parsePageQuery({ updated_since: 'garbage' })).toHaveProperty('error');
    expect(parsePageQuery({ updated_since: '2026-02-30T00:00:00Z' })).toHaveProperty('error');
    expect(parsePageQuery({ updated_since: '2026-01-02T03:04:05+05:30' })).toMatchObject({
      updatedSince: '2026-01-01T21:34:05.000Z',
    });
  });

  it('builds pages from limit + 1 rows', () => {
    const scope = ['t', '1'];
    const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const page = buildPage(rows, { limit: 2 }, SECRET, scope);
    expect(page.items).toHaveLength(2);
    expect(page.hasMore).toBe(true);
    const resolved = resolvePageRequest({ limit: '2', cursor: page.nextCursor }, SECRET, scope);
    expect(resolved).toMatchObject({ paginated: true, request: { limit: 2, after: [2] } });
    expect(resolvePageRequest({ cursor: page.nextCursor }, SECRET, ['t', '2'])).toEqual({ error: 'Invalid cursor' });
    expect(buildPage(rows.slice(0, 2), { limit: 2 }, SECRET, scope)).toEqual({ items: rows.slice(0, 2), nextCursor: null, hasMore: false });
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
  });
});

function createSchema(database: DatabaseSync) {
  database.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT, role TEXT, password_hash TEXT, created_at TEXT);
    CREATE TABLE rooms (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id INTEGER, room_number TEXT, created_at TEXT);
    CREATE TABLE beds (id INTEGER PRIMARY KEY AUTOINCREMENT, room_id INTEGER, bed_number TEXT);
    CREATE TABLE tenants (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id INTEGER, room_id INTEGER, bed_id INTEGER,
      name TEXT, phone TEXT, email TEXT, id_detail TEXT, status TEXT, created_at TEXT);
    CREATE TABLE payments (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id INTEGER, tenant_id INTEGER, period TEXT,
      amount REAL, date TEXT, method TEXT, ref TEXT, receipt_no TEXT, status TEXT, created_at TEXT, reviewed_at TEXT);
    CREATE TABLE expenses (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id INTEGER, category TEXT, amount REAL,
      date TEXT, note TEXT, created_at TEXT);
    CREATE TABLE complaints (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id INTEGER, tenant_id INTEGER, title TEXT,
      description TEXT, category TEXT, priority TEXT, status TEXT, resolution_note TEXT, created_at TEXT, updated_at TEXT);
    CREATE TABLE audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, action TEXT, details TEXT, ip TEXT, created_at TEXT);
  `);
}

function seed(database: DatabaseSync) {
  database.exec(`
    INSERT INTO rooms (property_id, room_number, created_at) VALUES (1, 'R_1', '2026-01-01T00:00:00.000Z'), (1, 'R2', '2026-01-01T00:00:00.000Z');
    INSERT INTO beds (room_id, bed_number) VALUES (1, 'A'), (2, 'A');
    INSERT INTO tenants (property_id, room_id, bed_id, name, phone, email, id_detail, status, created_at) VALUES
      (1, 1, 1, 'Asha', '111', 'asha@x.in', 'ID-100%', 'active', '2026-01-01T00:00:00.000Z'),
      (1, 2, 2, 'Bala', '222', NULL, NULL, 'active', '2026-01-02T00:00:00.000Z'),
      (1, 2, 2, 'Chitra', '333', NULL, NULL, 'checkedout', '2026-01-03T00:00:00.000Z');
    INSERT INTO payments (property_id, tenant_id, period, amount, date, method, ref, receipt_no, status, created_at) VALUES
      (1, 1, '2026-01', 100, '2026-01-05', 'Cash', 'a', 'R1', 'paid', '2026-01-05T00:00:00.000Z'),
      (1, 2, '2026-01', 200, '2026-01-06', 'Cash', 'b', 'R2', 'paid', '2026-01-06T00:00:00.000Z'),
      (1, 3, '2026-02', 300, '2026-02-06', 'Cash', 'c', 'R3', 'paid', '2026-02-06T00:00:00.000Z');
    INSERT INTO expenses (property_id, category, amount, date, note, created_at) VALUES
      (1, 'Power', 10, '2026-01-02', 'n1', '2026-01-02T00:00:00.000Z'),
      (1, 'Water', 20, '2026-01-03', 'n2', '2026-01-03T00:00:00.000Z'),
      (1, 'Power', 30, '2026-02-03', 'n3', '2026-02-03T00:00:00.000Z');
    INSERT INTO complaints (property_id, tenant_id, title, description, status, created_at) VALUES
      (1, 1, 'c1', 'd', 'pending', '2026-01-02T00:00:00.000Z'),
      (1, 2, 'c2', 'd', 'pending', '2026-01-03T00:00:00.000Z');
  `);
}

function migrated(): DatabaseSync {
  const database = new DatabaseSync(':memory:');
  createSchema(database);
  seed(database);
  migratePublicIds(database);
  migrateUpdatedAt(database);
  return database;
}

describe('migrations', () => {
  it('backfills public ids and updated_at, then fills them on insert via triggers', () => {
    const database = migrated();
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const rows = database.prepare('SELECT public_id, updated_at, created_at FROM tenants ORDER BY id').all() as Array<Record<string, string>>;
    expect(rows.every((row) => uuid.test(row.public_id))).toBe(true);
    expect(rows[0].updated_at).toBe(rows[0].created_at);

    database.exec("INSERT INTO tenants (property_id, room_id, bed_id, name, phone, status, created_at) VALUES (1, 1, 1, 'New', '9', 'active', 'x')");
    const inserted = database.prepare('SELECT public_id, updated_at FROM tenants WHERE name = ?').get('New') as Record<string, string>;
    expect(inserted.public_id).toMatch(uuid);
    expect(inserted.updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/);

    const before = database.prepare('SELECT updated_at FROM payments WHERE id = 1').get() as Record<string, string>;
    database.exec("UPDATE payments SET status = 'rejected' WHERE id = 1");
    const after = database.prepare('SELECT updated_at FROM payments WHERE id = 1').get() as Record<string, string>;
    expect(after.updated_at > before.updated_at).toBe(true);
    const ids = database.prepare('SELECT public_id FROM payments').all() as Array<Record<string, string>>;
    expect(new Set(ids.map((row) => row.public_id)).size).toBe(ids.length);
  });

  it('is idempotent and keeps explicit updated_at values', () => {
    const database = migrated();
    const before = database.prepare('SELECT public_id FROM users').all();
    migratePublicIds(database);
    migrateUpdatedAt(database);
    expect(database.prepare('SELECT public_id FROM users').all()).toEqual(before);

    database.exec("UPDATE complaints SET status = 'resolved', updated_at = '2030-01-01T00:00:00.000Z' WHERE id = 1");
    expect(database.prepare('SELECT updated_at FROM complaints WHERE id = 1').get()).toEqual({ updated_at: '2030-01-01T00:00:00.000Z' });
  });
});

describe('repository keyset paging', () => {
  it('pages every list by id without gaps and applies filters', () => {
    const database = migrated();
    const collect = (fetch: (after?: Array<string | number>) => Array<{ id: number }>) => {
      const ids: number[] = [];
      let after: Array<string | number> | undefined;
      for (let guard = 0; guard < 10; guard++) {
        const rows = fetch(after);
        const items = rows.slice(0, 1);
        ids.push(...items.map((row) => row.id));
        if (rows.length <= 1) break;
        after = [items[0].id];
      }
      return ids;
    };
    expect(collect((after) => getPropertyPayments(database, 1, undefined, { limit: 1, after }))).toEqual([1, 2, 3]);
    expect(collect((after) => getPropertyExpenses(database, 1, undefined, { limit: 1, after }))).toEqual([1, 2, 3]);
    expect(collect((after) => getPropertyComplaints(database, 1, { limit: 1, after }))).toEqual([1, 2]);
    expect(collect((after) => getPropertyTenants(database, 1, undefined, '2026-01', { limit: 1, after }))).toEqual([1, 2, 3]);
    expect(getPropertyPayments(database, 1, '2026-01', { limit: 10 }).map((p) => p.id)).toEqual([1, 2]);
    expect(getPropertyExpenses(database, 1, '2026-02', { limit: 10 }).map((p) => p.id)).toEqual([3]);
    expect(getPropertyTenants(database, 1, 'active', '2026-01', { limit: 10 }).map((t) => t.id)).toEqual([1, 2]);
  });

  it('searches tenants in SQL with escaped wildcards', () => {
    const database = migrated();
    const search = (term: string) => getPropertyTenants(database, 1, undefined, '2026-01', { limit: 10, search: term }).map((t) => t.id);
    expect(search('ASHA')).toEqual([1]);
    expect(search('r_1')).toEqual([1]);
    expect(search('100%')).toEqual([1]);
    expect(search('%')).toEqual([1]);
    expect(search('_')).toEqual([1]);
    expect(search('R2')).toEqual([2, 3]);
  });

  it('returns changed rows in updated_at order with a composite cursor', () => {
    const database = migrated();
    database.exec("UPDATE payments SET updated_at = '2026-03-01T00:00:00.000Z' WHERE id IN (1, 3)");
    database.exec("UPDATE payments SET updated_at = '2026-03-02T00:00:00.000Z' WHERE id = 2");
    const since = '2026-02-01T00:00:00.000Z';
    const first = getPropertyPayments(database, 1, undefined, { limit: 1, updatedSince: since });
    expect(first.map((p) => p.id)).toEqual([1, 3]);
    const next = getPropertyPayments(database, 1, undefined, {
      limit: 1,
      updatedSince: since,
      after: ['2026-03-01T00:00:00.000Z', 1],
    });
    expect(next.map((p) => p.id)).toEqual([3, 2]);
    expect(getPropertyPayments(database, 1, undefined, { limit: 5, updatedSince: '2026-03-02T00:00:00.000Z' })).toEqual([]);
    expect(first[0]).toHaveProperty('public_id');
  });
});

describe('audit log query', () => {
  it('joins users without exposing password hashes and filters newest first', () => {
    const database = new DatabaseSync(':memory:');
    createSchema(database);
    database.exec(`
      INSERT INTO users (name, email, role, password_hash, created_at) VALUES ('Sam', 'sam@x.in', 'superadmin', 'SECRET-HASH', 'x');
      INSERT INTO audit_logs (user_id, action, details, ip, created_at) VALUES
        (1, 'LOGIN', '', '1.1.1.1', '2026-01-01T10:00:00.000Z'),
        (NULL, 'SYSTEM', '', '', '2026-01-02T10:00:00.000Z'),
        (1, 'LOGIN', '', '1.1.1.1', '2026-01-03T10:00:00.000Z'),
        (1, 'VIEW', '', '1.1.1.1', '2026-01-04T10:00:00.000Z');
    `);
    const all = getAuditLogs(database, {}, { limit: 10 });
    expect(all.map((row) => row.id)).toEqual([4, 3, 2, 1]);
    expect(JSON.stringify(all)).not.toContain('SECRET-HASH');
    expect(all[0]).toMatchObject({ user_name: 'Sam', user_email: 'sam@x.in', user_role: 'superadmin' });
    expect(all[2]).toMatchObject({ user_id: null, user_name: null });

    expect(getAuditLogs(database, {}, { limit: 2 })).toHaveLength(3);
    expect(getAuditLogs(database, {}, { limit: 2, beforeId: 3 }).map((row) => row.id)).toEqual([2, 1]);
    expect(getAuditLogs(database, { action: 'LOGIN' }, { limit: 10 }).map((row) => row.id)).toEqual([3, 1]);
    expect(getAuditLogs(database, { userId: 1, from: '2026-01-02T00:00:00.000Z', to: '2026-01-03T23:59:59.999Z' }, { limit: 10 }).map((row) => row.id)).toEqual([3]);
  });
});
