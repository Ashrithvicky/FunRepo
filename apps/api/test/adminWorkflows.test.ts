import { afterEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import {
  AdminWriteError,
  approveAdminSignupRequest,
  createAdmin,
  deleteAdmin,
  rejectAdminSignupRequest,
  setAdminActive,
  submitAdminSignupRequest,
  updateAdmin,
} from '../admins.ts';
import { setClock } from '../clock.ts';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
type TestDatabase = InstanceType<typeof DatabaseSync>;

const PERMISSIONS = { canEditRentDeposit: true, canDeleteRecords: false, canExportBackup: true };

function createDatabase(): TestDatabase {
  const database = new DatabaseSync(':memory:');
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL,
      phone TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      token_version INTEGER NOT NULL DEFAULT 1,
      permissions TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE properties (
      id INTEGER PRIMARY KEY,
      admin_id INTEGER REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE TABLE admin_signup_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      requested_property_id TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      reviewer_note TEXT,
      assigned_property_id INTEGER,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );
    INSERT INTO properties (id) VALUES (1), (2);
  `);
  return database;
}

function expectWriteError(operation: () => unknown, statusCode: number, message: string): void {
  try {
    operation();
  } catch (error) {
    expect(error).toBeInstanceOf(AdminWriteError);
    expect((error as AdminWriteError).statusCode).toBe(statusCode);
    expect((error as AdminWriteError).message).toBe(message);
    return;
  }
  throw new Error('Expected AdminWriteError');
}

describe('SQLite admin workflows', () => {
  let database: TestDatabase | undefined;

  afterEach(() => {
    setClock(null);
    database?.close();
    database = undefined;
  });

  const newAdmin = (email = 'a@x.in', propertyId: number | null = null) => ({
    name: 'Asha',
    email,
    phone: '999',
    passwordHash: 'hash',
    propertyId,
    permissions: PERMISSIONS,
  });

  it('creates an admin with permissions, a clock timestamp and a property assignment', () => {
    const db = (database = createDatabase());
    setClock(() => new Date('2030-05-06T07:08:09.000Z'));

    const id = createAdmin(db, newAdmin('a@x.in', 2));

    expect(db.prepare('SELECT role, is_active, permissions, created_at FROM users WHERE id = ?').get(id)).toEqual({
      role: 'admin',
      is_active: 1,
      permissions: JSON.stringify(PERMISSIONS),
      created_at: '2030-05-06T07:08:09.000Z',
    });
    expect(db.prepare('SELECT admin_id FROM properties WHERE id = 2').get()).toEqual({ admin_id: id });
  });

  it('rejects duplicate emails and unknown properties without leaving partial writes', () => {
    const db = (database = createDatabase());
    createAdmin(db, newAdmin('a@x.in'));

    expectWriteError(() => createAdmin(db, newAdmin('a@x.in')), 409, 'An account with this email already exists');
    expectWriteError(() => createAdmin(db, newAdmin('b@x.in', 99)), 404, 'Selected property not found');
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 1 });
  });

  it('updates details and moves the assignment only when one is provided', () => {
    const db = (database = createDatabase());
    const id = createAdmin(db, newAdmin('a@x.in', 1));

    updateAdmin(db, id, { name: 'Renamed', phone: null, permissions: PERMISSIONS });
    expect(db.prepare('SELECT name, phone FROM users WHERE id = ?').get(id)).toEqual({ name: 'Renamed', phone: null });
    expect(db.prepare('SELECT admin_id FROM properties WHERE id = 1').get()).toEqual({ admin_id: id });

    updateAdmin(db, id, { name: 'Renamed', phone: null, permissions: PERMISSIONS, assignment: { propertyId: 2 } });
    expect(db.prepare('SELECT id, admin_id FROM properties ORDER BY id').all()).toEqual([
      { id: 1, admin_id: null },
      { id: 2, admin_id: id },
    ]);

    expectWriteError(
      () => updateAdmin(db, id, { name: 'X', phone: null, permissions: PERMISSIONS, assignment: { propertyId: 99 } }),
      404,
      'Selected property not found',
    );
    expectWriteError(() => updateAdmin(db, 12345, { name: 'X', phone: null, permissions: PERMISSIONS }), 404, 'Admin account not found');
  });

  it('suspends an admin by revoking sessions and unassigning, and removes admins cleanly', () => {
    const db = (database = createDatabase());
    const id = createAdmin(db, newAdmin('a@x.in', 1));

    setAdminActive(db, id, false);
    expect(db.prepare('SELECT is_active, token_version FROM users WHERE id = ?').get(id)).toEqual({
      is_active: 0,
      token_version: 2,
    });
    expect(db.prepare('SELECT admin_id FROM properties WHERE id = 1').get()).toEqual({ admin_id: null });

    deleteAdmin(db, id);
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 0 });
    expectWriteError(() => deleteAdmin(db, id), 404, 'Admin account not found');
    expectWriteError(() => setAdminActive(db, id, true), 404, 'Admin account not found');
  });

  it('submits, re-submits and blocks duplicate signup requests', () => {
    const db = (database = createDatabase());
    const input = { name: 'N', email: 'n@x.in', phone: '1', passwordHash: 'h', requestedPropertyId: '' };

    const first = submitAdminSignupRequest(db, input);
    expect(first.action).toBe('submitted');
    expectWriteError(
      () => submitAdminSignupRequest(db, input),
      409,
      'An admin access request for this email is already pending Super Admin approval',
    );

    rejectAdminSignupRequest(db, first.id, 'no');
    const again = submitAdminSignupRequest(db, input);
    expect(again).toEqual({ id: first.id, action: 're-submitted' });
    expect(db.prepare('SELECT status, reviewer_note FROM admin_signup_requests').get()).toEqual({
      status: 'pending',
      reviewer_note: null,
    });

    createAdmin(db, newAdmin('taken@x.in'));
    expectWriteError(() => submitAdminSignupRequest(db, { ...input, email: 'taken@x.in' }), 409, 'An account with this email already exists');
  });

  it('approves a pending request into an assigned admin and refuses reprocessing', () => {
    const db = (database = createDatabase());
    const { id: requestId } = submitAdminSignupRequest(db, {
      name: 'N', email: 'n@x.in', phone: '1', passwordHash: 'h', requestedPropertyId: '',
    });

    expectWriteError(
      () => approveAdminSignupRequest(db, requestId, { propertyId: 99, permissions: PERMISSIONS }),
      404,
      'Selected property not found',
    );
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 0 });

    const approved = approveAdminSignupRequest(db, requestId, { propertyId: 1, permissions: PERMISSIONS });
    expect(approved).toMatchObject({ name: 'N', email: 'n@x.in' });
    expect(db.prepare('SELECT admin_id FROM properties WHERE id = 1').get()).toEqual({ admin_id: approved.id });
    expect(db.prepare('SELECT status, assigned_property_id FROM admin_signup_requests').get()).toEqual({
      status: 'approved',
      assigned_property_id: 1,
    });

    expectWriteError(
      () => approveAdminSignupRequest(db, requestId, { propertyId: null, permissions: PERMISSIONS }),
      400,
      'This signup request has already been processed',
    );
    expectWriteError(() => rejectAdminSignupRequest(db, 999, null), 404, 'Admin signup request not found');
  });
});
