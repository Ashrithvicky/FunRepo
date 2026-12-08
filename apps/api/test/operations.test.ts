import { afterEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { setClock } from '../clock.ts';
import {
  createComplaint,
  createExpense,
  createNotice,
  createStayRequest,
  deleteExpense,
  deleteNotice,
  updateComplaintStatus,
} from '../operations.ts';
import {
  createProperty,
  PropertyWriteError,
  setPropertyStatus,
  updateProperty,
  upsertSharingRents,
} from '../properties.ts';
import { getExpenseScope, getNoticeScope, isDatabaseReady } from '../queries.ts';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
type TestDatabase = InstanceType<typeof DatabaseSync>;

const DETAILS = {
  name: 'Sunrise', address: 'A', city: 'C', phone: 'P', email: 'e@x.in',
  upi_id: 'u', bank_account_name: 'b', bank_account_number: 'n', bank_ifsc: 'IFSC0001',
};

function createDatabase(): TestDatabase {
  const database = new DatabaseSync(':memory:');
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (id INTEGER PRIMARY KEY, role TEXT NOT NULL);
    CREATE TABLE properties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, address TEXT, city TEXT, phone TEXT, email TEXT, upi_id TEXT,
      bank_account_name TEXT, bank_account_number TEXT, bank_ifsc TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      admin_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE rooms (id INTEGER PRIMARY KEY, property_id INTEGER NOT NULL, capacity INTEGER NOT NULL, rent_per_bed REAL);
    CREATE TABLE property_sharing_rents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL, capacity INTEGER NOT NULL, rent_per_bed REAL NOT NULL, updated_at TEXT NOT NULL,
      UNIQUE(property_id, capacity)
    );
    CREATE TABLE expenses (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id INTEGER NOT NULL, category TEXT NOT NULL, amount REAL NOT NULL, date TEXT NOT NULL, note TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE notices (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id INTEGER NOT NULL, title TEXT NOT NULL, message TEXT NOT NULL, priority TEXT, created_at TEXT NOT NULL);
    CREATE TABLE complaints (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id INTEGER NOT NULL, tenant_id INTEGER NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, category TEXT, priority TEXT, status TEXT, resolution_note TEXT, created_at TEXT NOT NULL, updated_at TEXT);
    CREATE TABLE stay_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, property_id INTEGER NOT NULL, tenant_id INTEGER NOT NULL, request_type TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, target_date TEXT, status TEXT, created_at TEXT NOT NULL);
    INSERT INTO users (id, role) VALUES (1, 'admin'), (2, 'admin'), (3, 'tenant');
  `);
  return database;
}

describe('SQLite property workflows', () => {
  let database: TestDatabase | undefined;

  afterEach(() => {
    setClock(null);
    database?.close();
    database = undefined;
  });

  it('creates a property and moves the admin from any previous property', () => {
    const db = (database = createDatabase());
    setClock(() => new Date('2030-01-02T03:04:05.000Z'));
    const first = createProperty(db, DETAILS, 1);
    const second = createProperty(db, { ...DETAILS, name: 'Other' }, 1);

    expect(db.prepare('SELECT id, admin_id, status, created_at FROM properties ORDER BY id').all()).toEqual([
      { id: first, admin_id: null, status: 'active', created_at: '2030-01-02T03:04:05.000Z' },
      { id: second, admin_id: 1, status: 'active', created_at: '2030-01-02T03:04:05.000Z' },
    ]);
  });

  it('rejects unknown or non-admin accounts and rolls back', () => {
    const db = (database = createDatabase());

    for (const adminId of [99, 3]) {
      expect(() => createProperty(db, DETAILS, adminId)).toThrow(PropertyWriteError);
    }
    expect(db.prepare('SELECT COUNT(*) AS n FROM properties').get()).toEqual({ n: 0 });
  });

  it('updates details without touching the assignment unless one is provided', () => {
    const db = (database = createDatabase());
    const id = createProperty(db, DETAILS, 1);

    updateProperty(db, id, { ...DETAILS, name: 'Renamed' });
    expect(db.prepare('SELECT name, admin_id FROM properties WHERE id = ?').get(id)).toEqual({ name: 'Renamed', admin_id: 1 });

    updateProperty(db, id, DETAILS, { adminId: null });
    expect(db.prepare('SELECT admin_id FROM properties WHERE id = ?').get(id)).toEqual({ admin_id: null });

    expect(() => updateProperty(db, id, DETAILS, { adminId: 99 })).toThrow('Selected Admin account does not exist');
    expect(() => updateProperty(db, 999, DETAILS)).toThrow('Property not found');
  });

  it('archives and restores, and upserts sharing rents onto existing rooms', () => {
    const db = (database = createDatabase());
    const id = createProperty(db, DETAILS, null);
    setPropertyStatus(db, id, 'archived');
    expect(db.prepare('SELECT status FROM properties WHERE id = ?').get(id)).toEqual({ status: 'archived' });
    setPropertyStatus(db, id, 'active');

    db.prepare('INSERT INTO rooms (property_id, capacity, rent_per_bed) VALUES (?, 2, 5000), (?, 3, 4000)').run(id, id);
    upsertSharingRents(db, id, [{ capacity: 2, rentPerBed: 7000 }]);
    upsertSharingRents(db, id, [{ capacity: 2, rentPerBed: 7500 }, { capacity: 3, rentPerBed: 4500 }]);

    expect(db.prepare('SELECT capacity, rent_per_bed FROM property_sharing_rents ORDER BY capacity').all()).toEqual([
      { capacity: 2, rent_per_bed: 7500 },
      { capacity: 3, rent_per_bed: 4500 },
    ]);
    expect(db.prepare('SELECT capacity, rent_per_bed FROM rooms ORDER BY capacity').all()).toEqual([
      { capacity: 2, rent_per_bed: 7500 },
      { capacity: 3, rent_per_bed: 4500 },
    ]);
  });
});

describe('SQLite expense, notice, complaint and request operations', () => {
  let database: TestDatabase | undefined;

  afterEach(() => {
    setClock(null);
    database?.close();
    database = undefined;
  });

  it('creates and deletes expenses and notices stamped by the clock', () => {
    const db = (database = createDatabase());
    setClock(() => new Date('2030-03-04T05:06:07.000Z'));

    const expenseId = createExpense(db, { propertyId: 1, category: 'Power', amount: 120, date: '2030-03-01', note: 'bill' });
    const noticeId = createNotice(db, { propertyId: 1, title: 'T', message: 'M', priority: 'high' });

    expect(getExpenseScope(db, expenseId)).toEqual({ property_id: 1, category: 'Power', amount: 120 });
    expect(getNoticeScope(db, noticeId)).toEqual({ id: noticeId, property_id: 1, title: 'T' });
    expect(db.prepare('SELECT created_at FROM expenses').get()).toEqual({ created_at: '2030-03-04T05:06:07.000Z' });

    deleteExpense(db, expenseId);
    deleteNotice(db, noticeId);
    expect(getExpenseScope(db, expenseId)).toBeUndefined();
    expect(getNoticeScope(db, noticeId)).toBeUndefined();
  });

  it('files complaints and stay requests as pending and updates complaint status', () => {
    const db = (database = createDatabase());
    setClock(() => new Date('2030-03-04T05:06:07.000Z'));

    const complaintId = createComplaint(db, {
      propertyId: 1, tenantId: 3, title: 'Leak', description: 'Tap', category: 'General', priority: 'high',
    });
    const requestId = createStayRequest(db, {
      propertyId: 1, tenantId: 3, requestType: 'Visitor', title: 'V', description: 'D', targetDate: null,
    });
    expect(db.prepare('SELECT status FROM complaints WHERE id = ?').get(complaintId)).toEqual({ status: 'pending' });
    expect(db.prepare('SELECT status, target_date FROM stay_requests WHERE id = ?').get(requestId)).toEqual({
      status: 'pending',
      target_date: null,
    });

    setClock(() => new Date('2030-03-05T00:00:00.000Z'));
    updateComplaintStatus(db, complaintId, 'resolved', '');
    expect(db.prepare('SELECT status, resolution_note, updated_at FROM complaints WHERE id = ?').get(complaintId)).toEqual({
      status: 'resolved',
      resolution_note: '',
      updated_at: '2030-03-05T00:00:00.000Z',
    });
  });

  it('reports readiness', () => {
    const db = createDatabase();
    expect(isDatabaseReady(db)).toBe(true);
    db.close();
    expect(isDatabaseReady(db)).toBe(false);
  });
});
