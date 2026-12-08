import { afterEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import {
  checkoutTenantRecord,
  createTenantRecord,
  restoreTenantRecord,
  TenantCreationError,
  TenantWriteError,
} from '../tenants.ts';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
type TestDatabase = InstanceType<typeof DatabaseSync>;

function createDatabase(): TestDatabase {
  const database = new DatabaseSync(':memory:');
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      phone TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE rooms (
      id INTEGER PRIMARY KEY,
      property_id INTEGER NOT NULL,
      rent_per_bed REAL
    );
    CREATE TABLE beds (
      id INTEGER PRIMARY KEY,
      room_id INTEGER NOT NULL,
      bed_number TEXT NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TABLE tenants (
      id INTEGER PRIMARY KEY,
      user_id INTEGER REFERENCES users(id),
      property_id INTEGER NOT NULL,
      room_id INTEGER NOT NULL,
      bed_id INTEGER NOT NULL,
      name TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      email TEXT,
      id_type TEXT,
      id_detail TEXT,
      emergency_name TEXT,
      emergency_phone TEXT,
      share_contact INTEGER,
      rent REAL NOT NULL,
      deposit REAL,
      joined_date TEXT NOT NULL,
      checkout_date TEXT,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    INSERT INTO rooms (id, property_id, rent_per_bed) VALUES (1, 10, 6500);
    INSERT INTO beds (id, room_id, bed_number, status) VALUES
      (1, 1, 'A', 'vacant'),
      (2, 1, 'B', 'vacant');
  `);
  return database;
}

const validInput = {
  propertyId: 10,
  roomId: 1,
  bedId: 1,
  name: 'New Tenant',
  phone: '9000000001',
  email: 'tenant@example.test',
  createPortalAccount: true,
  passwordHash: 'test-password-hash',
  rent: 6500,
  deposit: 10000,
  joinedDate: '2026-12-01',
  idType: 'Not recorded',
  idDetail: '',
  emergencyName: '',
  emergencyPhone: '',
  shareContact: false,
};

describe('SQLite tenant creation transaction', () => {
  let database: TestDatabase | undefined;

  afterEach(() => {
    database?.close();
    database = undefined;
  });

  it('creates the optional tenant account, stay, and occupied bed atomically', () => {
    const db = createDatabase();
    database = db;

    const created = createTenantRecord(db, validInput);

    expect(created).toMatchObject({ tenantId: 1, bedNumber: 'A', accountCreated: true });
    expect(db.prepare('SELECT role, email FROM users').get()).toMatchObject({
      role: 'tenant',
      email: 'tenant@example.test',
    });
    expect(db.prepare('SELECT status FROM beds WHERE id = 1').get()).toMatchObject({
      status: 'occupied',
    });
  });

  it('rolls back the account and bed change if stay insertion fails', () => {
    const db = createDatabase();
    database = db;
    db.prepare(`
      INSERT INTO tenants
        (id, property_id, room_id, bed_id, name, phone, rent, joined_date, status, created_at)
      VALUES (1, 10, 1, 1, 'Duplicate Name', '9000000000', 6500, '2026-11-01', 'checkedout', '2026-11-01')
    `).run();

    expect(() => createTenantRecord(db, { ...validInput, bedId: 2, name: 'Duplicate Name' })).toThrow();
    expect(db.prepare('SELECT COUNT(*) AS count FROM users').get()).toMatchObject({ count: 0 });
    expect(db.prepare('SELECT status FROM beds WHERE id = 2').get()).toMatchObject({ status: 'vacant' });
  });

  it('rejects reusing a non-tenant account without changing database state', () => {
    const db = createDatabase();
    database = db;
    db.prepare(`
      INSERT INTO users (id, name, email, password_hash, role, created_at)
      VALUES (1, 'Property Admin', 'tenant@example.test', 'hash', 'admin', '2026-01-01')
    `).run();

    expect(() => createTenantRecord(db, validInput)).toThrow(TenantCreationError);
    expect(() => createTenantRecord(db, validInput)).toThrow('That email is already assigned to a non-tenant account');
    expect(db.prepare('SELECT COUNT(*) AS count FROM tenants').get()).toMatchObject({ count: 0 });
    expect(db.prepare('SELECT status FROM beds WHERE id = 1').get()).toMatchObject({ status: 'vacant' });
  });

  it('rejects an unavailable bed before creating a portal account', () => {
    const db = createDatabase();
    database = db;
    db.prepare("UPDATE beds SET status = 'occupied' WHERE id = 1").run();

    expect(() => createTenantRecord(db, validInput)).toThrow(TenantCreationError);
    expect(() => createTenantRecord(db, validInput)).toThrow('Selected bed is already occupied or unavailable');
    expect(db.prepare('SELECT COUNT(*) AS count FROM users').get()).toMatchObject({ count: 0 });
  });

  it('checks out a tenant and frees the bed in one transaction', () => {
    const db = createDatabase();
    database = db;
    db.prepare(`
      INSERT INTO tenants
        (id, property_id, room_id, bed_id, name, phone, rent, joined_date, status, created_at)
      VALUES (1, 10, 1, 1, 'Current Tenant', '9000000000', 6500, '2026-11-01', 'active', '2026-11-01')
    `).run();
    db.prepare("UPDATE beds SET status = 'occupied' WHERE id = 1").run();

    expect(checkoutTenantRecord(db, 1, '2026-12-07')).toBe('Current Tenant');
    expect(db.prepare('SELECT status, checkout_date FROM tenants WHERE id = 1').get()).toMatchObject({
      status: 'checkedout',
      checkout_date: '2026-12-07',
    });
    expect(db.prepare('SELECT status FROM beds WHERE id = 1').get()).toMatchObject({ status: 'vacant' });
  });

  it('restores a tenant only when the original bed is vacant', () => {
    const db = createDatabase();
    database = db;
    db.prepare(`
      INSERT INTO tenants
        (id, property_id, room_id, bed_id, name, phone, rent, joined_date, checkout_date, status, created_at)
      VALUES (1, 10, 1, 1, 'Former Tenant', '9000000000', 6500, '2026-11-01', '2026-12-01', 'checkedout', '2026-11-01')
    `).run();

    expect(restoreTenantRecord(db, 1)).toBe('Former Tenant');
    expect(db.prepare('SELECT status, checkout_date FROM tenants WHERE id = 1').get()).toMatchObject({
      status: 'active',
      checkout_date: null,
    });
    expect(db.prepare('SELECT status FROM beds WHERE id = 1').get()).toMatchObject({ status: 'occupied' });

    db.prepare("UPDATE tenants SET status = 'checkedout', checkout_date = '2026-12-01' WHERE id = 1").run();
    expect(() => restoreTenantRecord(db, 1)).toThrow(TenantWriteError);
    expect(() => restoreTenantRecord(db, 1)).toThrow(
      'Original bed is no longer vacant. Restore is only possible when the original bed is vacant.',
    );
    expect(db.prepare("SELECT status FROM tenants WHERE id = 1").get()).toMatchObject({ status: 'checkedout' });
  });
});
