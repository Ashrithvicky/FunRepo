import { afterEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import {
  PaymentWriteError,
  recordVerifiedPayment,
  reviewPayment,
  submitTenantPayment,
} from '../payments.ts';
import { getPropertyFinancialSummary, getTenantLedger } from '../queries.ts';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
type TestDatabase = InstanceType<typeof DatabaseSync>;

function createDatabase(): TestDatabase {
  const database = new DatabaseSync(':memory:');
  database.exec(`
    CREATE TABLE tenants (
      id INTEGER PRIMARY KEY,
      property_id INTEGER NOT NULL,
      rent REAL NOT NULL,
      deposit REAL DEFAULT 0,
      status TEXT NOT NULL,
      joined_date TEXT NOT NULL,
      checkout_date TEXT
    );
    CREATE TABLE beds (id INTEGER PRIMARY KEY, room_id INTEGER, status TEXT);
    CREATE TABLE rooms (id INTEGER PRIMARY KEY, property_id INTEGER);
    CREATE TABLE expenses (id INTEGER PRIMARY KEY, property_id INTEGER, category TEXT, amount REAL, date TEXT);
    CREATE TABLE payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL,
      tenant_id INTEGER NOT NULL,
      period TEXT NOT NULL,
      amount REAL NOT NULL,
      date TEXT NOT NULL,
      method TEXT NOT NULL,
      ref TEXT NOT NULL,
      receipt_no TEXT UNIQUE NOT NULL,
      status TEXT DEFAULT 'paid',
      created_at TEXT NOT NULL,
      review_note TEXT,
      reviewed_at TEXT,
      reviewed_by INTEGER
    );
    INSERT INTO tenants (id, property_id, rent, status, joined_date) VALUES
      (1, 10, 6000, 'active', '2026-01-01'),
      (2, 10, 6000, 'checkedout', '2026-01-01');
  `);
  return database;
}

const input = { propertyId: 10, tenantId: 1, period: '2026-12', amount: 2500, method: 'UPI' as const, ref: 'UTR-1001' };

describe('payment submission and review', () => {
  let database: TestDatabase | undefined;

  afterEach(() => {
    database?.close();
    database = undefined;
  });

  it('keeps a submitted payment out of rent totals until it is approved', () => {
    const db = createDatabase();
    database = db;

    const id = submitTenantPayment(db, input, '2026-12-07');
    expect(db.prepare('SELECT status FROM payments WHERE id = ?').get(id)).toMatchObject({ status: 'pending' });
    expect(getPropertyFinancialSummary(db, 10, '2026-12').collectedRent).toBe(0);
    expect(getTenantLedger(db, 1, '2026-12', '2026-12')).toEqual([
      { period: '2026-12', rentDue: 6000, paid: 0, balance: 6000 },
    ]);

    expect(reviewPayment(db, id, 'approve', 'Matched bank credit', 99, '2026-12-08')).toEqual({
      status: 'paid',
      receiptNo: 'SD-2026-001',
    });
    expect(getPropertyFinancialSummary(db, 10, '2026-12').collectedRent).toBe(2500);
    expect(getTenantLedger(db, 1, '2026-12', '2026-12')[0]).toMatchObject({ paid: 2500, balance: 3500 });
  });

  it('rejects a payment without crediting it and blocks a second review', () => {
    const db = createDatabase();
    database = db;
    const id = submitTenantPayment(db, input, '2026-12-07');

    expect(reviewPayment(db, id, 'reject', 'No matching credit', 99, '2026-12-08')).toEqual({ status: 'rejected' });
    expect(getPropertyFinancialSummary(db, 10, '2026-12').collectedRent).toBe(0);
    expect(() => reviewPayment(db, id, 'approve', '', 99, '2026-12-08')).toThrow('already been reviewed');
    // A rejected reference may be resubmitted with corrected details.
    expect(submitTenantPayment(db, input, '2026-12-09')).toBeGreaterThan(id);
  });

  it('rejects duplicate references and inactive tenants', () => {
    const db = createDatabase();
    database = db;
    submitTenantPayment(db, input, '2026-12-07');

    expect(() => submitTenantPayment(db, { ...input, ref: 'utr-1001' }, '2026-12-07')).toThrow(PaymentWriteError);
    expect(() => submitTenantPayment(db, { ...input, tenantId: 2, ref: 'UTR-2' }, '2026-12-07')).toThrow(
      'Active tenant not found in this property',
    );
    expect(() => submitTenantPayment(db, { ...input, propertyId: 11, ref: 'UTR-3' }, '2026-12-07')).toThrow(
      PaymentWriteError,
    );
  });

  it('issues sequential receipt numbers for admin-recorded payments', () => {
    const db = createDatabase();
    database = db;

    expect(recordVerifiedPayment(db, input, '2026-12-07', 99)).toMatchObject({ receiptNo: 'SD-2026-001' });
    expect(recordVerifiedPayment(db, { ...input, ref: 'CASH-2', method: 'Cash' }, '2026-12-08', 99)).toMatchObject({
      receiptNo: 'SD-2026-002',
    });
    expect(getPropertyFinancialSummary(db, 10, '2026-12').collectedRent).toBe(5000);
  });
});
