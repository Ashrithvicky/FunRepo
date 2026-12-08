import { afterEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import {
  getAdminPropertyIds,
  getAdminProperties,
  getAllPropertyIds,
  getAuthUser,
  getBackupExportData,
  getPropertyBedAvailability,
  getPropertyComplaints,
  getPropertyExpenses,
  getPropertyFinancialSummary,
  getPaymentReceipt,
  getPropertyPayments,
  getPropertyNotices,
  getPropertyReminders,
  getPropertyRooms,
  getPropertySharingRents,
  getPropertyTenants,
  getSignInUserByEmail,
  hasProperty,
  getSuperadminAdminSignupRequests,
  getSuperadminAdmins,
  getSuperadminProperties,
  getTenantDetailsForAuthUser,
  getTenantIdentityForUser,
  getTenantComplaints,
  getTenantLedger,
  getTenantPayments,
  getTenantProperties,
  getTenantRequests,
  getTenantRoommates,
  getTenantStay,
} from '../queries.ts';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
type TestDatabase = InstanceType<typeof DatabaseSync>;

function createDatabase(): TestDatabase {
  const database = new DatabaseSync(':memory:');
  database.exec(`
    CREATE TABLE properties (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT,
      city TEXT,
      phone TEXT,
      email TEXT,
      upi_id TEXT,
      bank_account_name TEXT,
      bank_account_number TEXT,
      bank_ifsc TEXT,
      status TEXT,
      admin_id INTEGER,
      created_at TEXT
    );
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      phone TEXT,
      is_active INTEGER,
      token_version INTEGER NOT NULL DEFAULT 1,
      permissions TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE rooms (
      id INTEGER PRIMARY KEY,
      property_id INTEGER NOT NULL,
      room_number TEXT NOT NULL,
      floor INTEGER,
      capacity INTEGER NOT NULL,
      rent_per_bed REAL,
      room_type TEXT,
      has_bathroom INTEGER,
      created_at TEXT
    );
    CREATE TABLE beds (
      id INTEGER PRIMARY KEY,
      room_id INTEGER NOT NULL,
      bed_number TEXT NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TABLE tenants (
      id INTEGER PRIMARY KEY,
      user_id INTEGER,
      property_id INTEGER NOT NULL,
      room_id INTEGER NOT NULL,
      bed_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      id_detail TEXT,
      emergency_phone TEXT,
      share_contact INTEGER DEFAULT 0,
      rent REAL NOT NULL,
      deposit REAL DEFAULT 0,
      status TEXT NOT NULL,
      joined_date TEXT NOT NULL,
      checkout_date TEXT,
      created_at TEXT
    );
    CREATE TABLE payments (
      id INTEGER PRIMARY KEY,
      property_id INTEGER NOT NULL,
      tenant_id INTEGER NOT NULL,
      period TEXT NOT NULL,
      amount REAL NOT NULL,
      date TEXT NOT NULL,
      method TEXT NOT NULL,
      ref TEXT NOT NULL,
      receipt_no TEXT NOT NULL,
      status TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE expenses (
      id INTEGER PRIMARY KEY,
      property_id INTEGER NOT NULL,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      date TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE complaints (
      id INTEGER PRIMARY KEY,
      property_id INTEGER NOT NULL,
      tenant_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT,
      priority TEXT,
      status TEXT,
      resolution_note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT
    );
    CREATE TABLE stay_requests (
      id INTEGER PRIMARY KEY,
      property_id INTEGER NOT NULL,
      tenant_id INTEGER NOT NULL,
      request_type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      target_date TEXT,
      status TEXT NOT NULL,
      admin_remark TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT
    );
    CREATE TABLE property_sharing_rents (
      id INTEGER PRIMARY KEY,
      property_id INTEGER NOT NULL,
      capacity INTEGER NOT NULL,
      rent_per_bed REAL NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE admin_signup_requests (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      requested_property_id TEXT,
      status TEXT NOT NULL,
      reviewer_note TEXT,
      assigned_property_id INTEGER,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );
    CREATE TABLE notices (
      id INTEGER PRIMARY KEY,
      property_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    INSERT INTO users (id, name, email, password_hash, role, phone, is_active, token_version, permissions, created_at)
    VALUES
      (10, 'Test Admin', 'admin@example.test', 'hashed-admin', 'admin', '9000000010', 1, 1, '{"canEditRentDeposit":true}', '2026-01-01'),
      (11, 'Archived Admin', 'archived@example.test', 'hashed-archived', 'admin', '9000000011', 0, 1, NULL, '2026-01-02'),
      (12, 'Platform Owner', 'superadmin@example.test', 'hashed-owner', 'superadmin', '', 1, 1, NULL, '2026-01-03');
    INSERT INTO properties
      (id, name, address, city, phone, email, upi_id, bank_account_name, bank_account_number, bank_ifsc, status, admin_id, created_at)
    VALUES
      (1, 'Test PG', '1 Test Street', 'Chennai', '9000000000', 'pg@example.test', 'test@upi', 'Test Account', '1234567890', 'TEST0001', 'active', 10, '2026-01-01'),
      (2, 'Archived PG', '2 Test Street', 'Chennai', '', '', '', '', '', '', 'archived', 11, '2026-01-02');
    INSERT INTO rooms VALUES
      (1, 1, '101', 1, 2, 6500, 'Non-AC', 1, '2026-01-01'),
      (2, 1, '102', 1, 1, 7000, 'AC', 0, '2026-01-02');
    INSERT INTO beds VALUES
      (1, 1, 'A', 'occupied'),
      (2, 1, 'B', 'vacant'),
      (3, 2, 'A', 'occupied');
    INSERT INTO tenants
      (id, user_id, property_id, room_id, bed_id, name, phone, rent, deposit, status, joined_date, checkout_date)
    VALUES
      (1, 101, 1, 1, 1, 'Tenant One', '9000000001', 6500, 10000, 'active', '2026-09-05', NULL),
      (2, 102, 1, 2, 3, 'Tenant Two', '9000000002', 6000, 8000, 'active', '2026-10-01', NULL),
      (3, 103, 1, 2, 3, 'Former Tenant', '9000000003', 7000, 5000, 'checkedout', '2026-07-01', '2026-10-31');
    INSERT INTO payments
      (id, property_id, tenant_id, period, amount, date, method, ref, receipt_no, status, created_at)
    VALUES
      (1, 1, 1, '2026-12', 3000, '2026-12-01', 'UPI', 'REF-1', 'R-1', 'paid', '2026-12-01'),
      (2, 1, 2, '2026-12', 7000, '2026-12-02', 'Cash', 'REF-2', 'R-2', 'paid', '2026-12-02'),
      (3, 1, 1, '2026-11', 6500, '2026-11-02', 'UPI', 'REF-3', 'R-3', 'paid', '2026-11-02');
    INSERT INTO expenses
      (id, property_id, category, amount, date, note, created_at)
    VALUES
      (1, 1, 'Electricity', 1200, '2026-12-03', 'Bill', '2026-12-03'),
      (2, 1, 'Internet', 800, '2026-12-04', 'Monthly plan', '2026-12-04');
    INSERT INTO complaints
      (id, property_id, tenant_id, title, description, category, priority, status, created_at)
    VALUES
      (1, 1, 1, 'Pending repair', 'A tap is leaking', 'Plumbing', 'low', 'pending', '2026-12-02'),
      (2, 1, 1, 'Active repair', 'A fan is noisy', 'Electrical', 'medium', 'in_progress', '2026-12-03'),
      (3, 2, 1, 'Other property', 'Not visible', 'General', 'low', 'pending', '2026-12-04');
    INSERT INTO stay_requests
      (id, property_id, tenant_id, request_type, title, description, target_date, status, created_at)
    VALUES
      (1, 1, 1, 'Bed Change', 'Request 1', 'First request', NULL, 'pending', '2026-12-02'),
      (2, 1, 2, 'Visitor', 'Other tenant request', 'Not visible', NULL, 'pending', '2026-12-04');
    INSERT INTO property_sharing_rents
      (id, property_id, capacity, rent_per_bed, updated_at)
    VALUES
      (1, 1, 2, 6800, '2026-01-01'),
      (2, 1, 3, 7400, '2026-01-01');
    INSERT INTO admin_signup_requests
      (id, name, email, phone, requested_property_id, status, reviewer_note, assigned_property_id, created_at, reviewed_at)
    VALUES
      (1, 'Pending Admin', 'pending@example.test', '9000000020', 'Test PG', 'pending', NULL, NULL, '2026-12-01', NULL),
      (2, 'Rejected Admin', 'rejected@example.test', '9000000021', NULL, 'rejected', 'Not approved', 2, '2026-12-02', '2026-12-03');
    INSERT INTO notices VALUES
      (1, 1, 'Water maintenance', 'Water will be unavailable in the morning.', '2026-12-05'),
      (2, 1, 'Holiday notice', 'Office is closed on the holiday.', '2026-12-06'),
      (3, 2, 'Other property notice', 'Not visible.', '2026-12-07');
  `);
  return database;
}

describe('SQLite repository queries', () => {
  let database: TestDatabase | undefined;

  afterEach(() => {
    database?.close();
    database = undefined;
  });

  it('loads auth context and payment receipt details', () => {
    const db = createDatabase();
    database = db;

    expect(getSignInUserByEmail(db, 'ADMIN@EXAMPLE.TEST')).toMatchObject({
      id: 10,
      name: 'Test Admin',
      password_hash: 'hashed-admin',
      token_version: 1,
    });
    expect(getSignInUserByEmail(db, 'missing@example.test')).toBeUndefined();
    expect(getAuthUser(db, 10)).toMatchObject({
      id: 10,
      role: 'admin',
      permissions: '{"canEditRentDeposit":true}',
    });
    expect(getTenantIdentityForUser(db, 101)).toEqual({ id: 1, property_id: 1 });
    expect(getAdminPropertyIds(db, 10)).toEqual([1]);
    expect(getAllPropertyIds(db)).toEqual([1, 2]);
    expect(hasProperty(db, 1)).toBe(true);
    expect(hasProperty(db, 999)).toBe(false);
    expect(getTenantDetailsForAuthUser(db, 101)).toMatchObject({
      id: 1,
      room_number: '101',
      bed_number: 'A',
      property_name: 'Test PG',
      property_address: '1 Test Street',
    });
    expect(getPaymentReceipt(db, 1)).toMatchObject({
      id: 1,
      tenant_name: 'Tenant One',
      monthly_rent: 6500,
      property_city: 'Chennai',
    });
    expect(getPaymentReceipt(db, 999)).toBeUndefined();
  });

  it('loads notices and preserves export scoping for each requested property set', () => {
    const db = createDatabase();
    database = db;
    db.exec(`
      INSERT INTO rooms VALUES (3, 2, '201', 2, 1, 5000, 'Non-AC', 0, '2026-01-03');
      INSERT INTO beds VALUES (4, 3, 'A', 'occupied');
      INSERT INTO tenants
        (id, user_id, property_id, room_id, bed_id, name, phone, rent, deposit, status, joined_date)
      VALUES (4, 104, 2, 3, 4, 'Archived Tenant', '', 5000, 0, 'active', '2026-01-03');
      INSERT INTO payments
        (id, property_id, tenant_id, period, amount, date, method, ref, receipt_no, status, created_at)
      VALUES (4, 2, 4, '2026-12', 5000, '2026-12-03', 'Cash', 'REF-4', 'R-4', 'paid', '2026-12-03');
      INSERT INTO expenses
        (id, property_id, category, amount, date, note, created_at)
      VALUES (3, 2, 'Cleaning', 500, '2026-12-04', 'Service', '2026-12-04');
    `);

    expect(getPropertyNotices(db, 1).map((notice) => notice.id)).toEqual([2, 1]);
    const allProperties = getBackupExportData(db);
    expect(allProperties.properties.map((property) => property.id)).toEqual([1, 2]);
    expect(allProperties.rooms.map((room) => room.property_id)).toEqual([1, 1, 2]);

    const scoped = getBackupExportData(db, [1]);
    expect(scoped.properties.map((property) => property.id)).toEqual([1]);
    expect(scoped.rooms.map((room) => room.property_id)).toEqual([1, 1]);
    expect(scoped.beds.map((bed) => bed.property_name)).toEqual(['Test PG', 'Test PG', 'Test PG']);
    expect(scoped.tenants.map((tenant) => tenant.property_id)).toEqual([1, 1, 1]);
    expect(scoped.payments.map((payment) => payment.property_id)).toEqual([1, 1, 1]);
    expect(scoped.expenses.map((expense) => expense.property_id)).toEqual([1, 1]);

    const none = getBackupExportData(db, []);
    expect(none).toEqual({
      properties: [],
      rooms: [],
      beds: [],
      tenants: [],
      payments: [],
      expenses: [],
    });
  });

  it('scopes property lists by role and merges configured sharing rents', () => {
    const db = createDatabase();
    database = db;

    const superadminProperties = getSuperadminProperties(db);
    expect(superadminProperties.map((property) => property.id)).toEqual([1, 2]);
    expect(superadminProperties[0]).toMatchObject({
      admin_name: 'Test Admin',
      admin_email: 'admin@example.test',
      admin_active: 1,
      room_count: 2,
      active_tenants: 2,
    });
    expect(getAdminProperties(db, 10).map((property) => property.id)).toEqual([1]);
    expect(getTenantProperties(db, 101).map((property) => property.id)).toEqual([1]);
    expect(getTenantProperties(db, 999)).toEqual([]);
    expect(getPropertySharingRents(db, 1)).toEqual([
      { capacity: 1, rent_per_bed: 7000, room_count: 1 },
      { capacity: 2, rent_per_bed: 6800, room_count: 1 },
      { capacity: 3, rent_per_bed: 7400, room_count: 0 },
    ]);
  });

  it('loads property tenant directories with status filters and current-period totals', () => {
    const db = createDatabase();
    database = db;

    const tenants = getPropertyTenants(db, 1, undefined, '2026-12');
    expect(tenants.map((tenant) => tenant.id)).toEqual([1, 2, 3]);
    expect(tenants[0]).toMatchObject({
      room_number: '101',
      bed_number: 'A',
      current_month_paid: 3000,
    });
    expect(getPropertyTenants(db, 1, 'active', '2026-12').map((tenant) => tenant.id)).toEqual([1, 2]);
    expect(getPropertyTenants(db, 1, 'checkedout', '2026-12').map((tenant) => tenant.id)).toEqual([3]);
  });

  it('loads admin roster and signup review queue in their legacy order', () => {
    const db = createDatabase();
    database = db;

    expect(getSuperadminAdmins(db).map((admin) => ({
      id: admin.id,
      assigned_property_id: admin.assigned_property_id,
      assigned_property_status: admin.assigned_property_status,
    }))).toEqual([
      { id: 10, assigned_property_id: 1, assigned_property_status: 'active' },
      { id: 11, assigned_property_id: 2, assigned_property_status: 'archived' },
    ]);
    expect(getSuperadminAdminSignupRequests(db).map((request) => ({
      id: request.id,
      status: request.status,
      assigned_property_name: request.assigned_property_name,
    }))).toEqual([
      { id: 1, status: 'pending', assigned_property_name: null },
      { id: 2, status: 'rejected', assigned_property_name: 'Archived PG' },
    ]);
  });

  it('loads rooms and beds with active tenant details in one joined query', () => {
    database = createDatabase();

    const rooms = getPropertyRooms(database, 1);

    expect(rooms).toHaveLength(2);
    expect(rooms[0]).toMatchObject({
      id: 1,
      occupied: 1,
      vacant: 1,
      beds: [
        { id: 1, bed_number: 'A', tenant_id: 1, tenant_name: 'Tenant One' },
        { id: 2, bed_number: 'B', tenant_id: null, tenant_name: null },
      ],
    });
    expect(rooms[1].beds).toEqual([
      {
        id: 3,
        room_id: 2,
        bed_number: 'A',
        status: 'occupied',
        tenant_id: 2,
        tenant_name: 'Tenant Two',
        tenant_phone: '9000000002',
        tenant_status: 'active',
      },
    ]);
  });

  it('computes monthly income, outstanding rent, expenses, and occupancy', () => {
    database = createDatabase();

    const summary = getPropertyFinancialSummary(database, 1, '2026-12');

    expect(summary).toMatchObject({
      period: '2026-12',
      expectedRent: 12500,
      collectedRent: 10000,
      outstandingRent: 3500,
      totalExpenses: 2000,
      netCashFlow: 8000,
      totalDeposits: 18000,
      totalBeds: 3,
      occupiedBeds: 2,
      vacantBeds: 1,
      occupancyRate: 67,
      expenseBreakdown: [
        { category: 'Electricity', cat_total: 1200 },
        { category: 'Internet', cat_total: 800 },
      ],
    });
  });

  it('builds current-period reminders from an aggregate payment join', () => {
    database = createDatabase();

    const reminders = getPropertyReminders(database, 1, '2026-12');

    expect(reminders).toHaveLength(2);
    expect(reminders[0]).toMatchObject({
      id: 1,
      paid_amount: 3000,
      balance: 3500,
      isFullyPaid: false,
      property_name: 'Test PG',
      room_number: '101',
    });
    expect(reminders[1]).toMatchObject({
      id: 2,
      paid_amount: 7000,
      balance: 0,
      isFullyPaid: true,
    });
  });

  it('filters payment and expense lists by period and returns newest records first', () => {
    database = createDatabase();

    const payments = getPropertyPayments(database, 1, '2026-12');
    const expenses = getPropertyExpenses(database, 1, '2026-12');

    expect(payments.map((payment) => payment.id)).toEqual([2, 1]);
    expect(payments[0]).toMatchObject({
      tenant_name: 'Tenant Two',
      room_number: '102',
      bed_number: 'A',
      receipt_no: 'R-2',
    });
    expect(expenses.map((expense) => expense.id)).toEqual([2, 1]);
    expect(getPropertyPayments(database, 1, '2026-10')).toEqual([]);
    expect(getPropertyExpenses(database, 1, '2026-10')).toEqual([]);
    expect(getPropertyPayments(database, 1, '').map((payment) => payment.id)).toEqual([2, 1, 3]);
    expect(getPropertyExpenses(database, 1, '').map((expense) => expense.id)).toEqual([2, 1]);
  });

  it('finds vacant beds over a requested date range', () => {
    database = createDatabase();

    const beds = getPropertyBedAvailability(database, 1, '2026-12-01', '2026-12-31');

    expect(beds.filter((bed) => bed.isAvailable).map((bed) => bed.bed_number)).toEqual(['B']);
  });

  it('rejects invalid availability and billing date ranges', () => {
    const db = createDatabase();
    database = db;

    expect(() => getPropertyBedAvailability(db, 1, '2026-02-31', '2026-03-01')).toThrow(
      'startDate must use a valid YYYY-MM-DD date',
    );
    expect(() => getTenantLedger(db, 1, '2026-12', '2026-11')).toThrow(
      'toPeriod must be the same as or later than fromPeriod',
    );
  });

  it('computes a tenant ledger across months, including unpaid balance', () => {
    database = createDatabase();

    const ledger = getTenantLedger(database, 1, '2026-11', '2026-12');

    expect(ledger).toEqual([
      { period: '2026-11', rentDue: 6500, paid: 6500, balance: 0 },
      { period: '2026-12', rentDue: 6500, paid: 3000, balance: 3500 },
    ]);
  });

  it('loads a tenant stay with current-period payment totals and property details', () => {
    const db = createDatabase();
    database = db;

    const stay = getTenantStay(db, 101, '2026-12');
    expect(stay).toMatchObject({
      id: 1,
      room_number: '101',
      bed_number: 'A',
      property_name: 'Test PG',
      property_city: 'Chennai',
      currentPeriod: '2026-12',
      currentMonthPaid: 3000,
      currentMonthDue: 3500,
    });
    expect(stay).not.toHaveProperty('current_month_paid');
    expect(getTenantStay(db, 999, '2026-12')).toBeUndefined();
  });

  it('limits tenant roommates and payment history to the linked tenant', () => {
    const db = createDatabase();
    database = db;
    db.prepare("UPDATE beds SET status = 'occupied' WHERE id = 2").run();
    db.prepare(`
      INSERT INTO tenants
        (id, user_id, property_id, room_id, bed_id, name, phone, rent, deposit, status, joined_date, share_contact)
      VALUES (4, 104, 1, 1, 2, 'Roommate', '9000000004', 6500, 0, 'active', '2026-12-01', 0)
    `).run();

    expect(getTenantRoommates(db, 101)).toEqual([
      { id: 4, name: 'Roommate', phone: null, bed_number: 'B' },
    ]);
    db.prepare('UPDATE tenants SET share_contact = 1 WHERE id = 4').run();
    expect(getTenantRoommates(db, 101)).toEqual([
      { id: 4, name: 'Roommate', phone: '9000000004', bed_number: 'B' },
    ]);
    expect(getTenantPayments(db, 101)?.map((payment) => payment.id)).toEqual([1, 3]);
    expect(getTenantRoommates(db, 999)).toBeNull();
    expect(getTenantPayments(db, 999)).toBeNull();
  });

  it('resolves tenant identity to the active stay and ignores ended stays', () => {
    const db = createDatabase();
    database = db;
    db.prepare(`
      INSERT INTO tenants
        (id, user_id, property_id, room_id, bed_id, name, phone, rent, deposit, status, joined_date)
      VALUES (5, 101, 1, 2, 3, 'Tenant One Again', '9000000001', 7000, 0, 'active', '2026-12-05')
    `).run();
    db.prepare("UPDATE tenants SET status = 'checkedout' WHERE id = 1").run();

    expect(getTenantIdentityForUser(db, 101)).toEqual({ id: 5, property_id: 1 });
    expect(getTenantStay(db, 101, '2026-12')).toMatchObject({ id: 5, room_number: '102' });

    db.prepare("UPDATE tenants SET status = 'checkedout' WHERE id = 5").run();
    expect(getTenantIdentityForUser(db, 101)).toBeUndefined();
    expect(getTenantStay(db, 101, '2026-12')).toBeUndefined();
    expect(getTenantProperties(db, 101)).toEqual([]);
    expect(getTenantDetailsForAuthUser(db, 101)).toBeUndefined();
    expect(getTenantRoommates(db, 101)).toBeNull();
    expect(getTenantPayments(db, 101)).toBeNull();
  });

  it('limits tenant complaints and stay requests to the linked tenant', () => {
    const db = createDatabase();
    database = db;
    db.prepare(`
      INSERT INTO complaints
        (id, property_id, tenant_id, title, description, category, priority, status, created_at)
      VALUES (4, 1, 2, 'Another tenant', 'Not visible', 'General', 'low', 'pending', '2026-12-10')
    `).run();

    expect(getTenantComplaints(db, 101)?.map((complaint) => complaint.id)).toEqual([3, 2, 1]);
    expect(getTenantRequests(db, 101)?.map((request) => request.id)).toEqual([1]);
    expect(getTenantComplaints(db, 999)).toBeNull();
    expect(getTenantRequests(db, 999)).toBeNull();
  });

  it('scopes complaint lists to the property and keeps the existing status ordering', () => {
    database = createDatabase();

    const complaints = getPropertyComplaints(database, 1);

    expect(complaints.map((complaint) => complaint.title)).toEqual([
      'Active repair',
      'Pending repair',
    ]);
    expect(complaints[0]).toMatchObject({
      tenant_name: 'Tenant One',
      tenant_phone: '9000000001',
      room_number: '101',
    });
  });
});
