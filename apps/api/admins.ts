import { DatabaseSync } from 'node:sqlite';
import type { AdminPermissions } from './auth.ts';
import { nowIso } from './clock.ts';
import { withImmediateTransaction } from './transactions.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export class AdminWriteError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'AdminWriteError';
    this.statusCode = statusCode;
  }
}

const ACCOUNT_EXISTS = 'An account with this email already exists';
const PROPERTY_NOT_FOUND = 'Selected property not found';
const ADMIN_NOT_FOUND = 'Admin account not found';
const REQUEST_NOT_FOUND = 'Admin signup request not found';
const REQUEST_PROCESSED = 'This signup request has already been processed';

export function assignPropertyToAdminOneToOne(
  database: SqliteDatabase,
  propertyId: number | null,
  adminId: number | null,
): void {
  if (adminId !== null) {
    database.prepare('UPDATE properties SET admin_id = NULL WHERE admin_id = ?').run(adminId);
  }
  if (propertyId !== null) {
    database.prepare('UPDATE properties SET admin_id = ? WHERE id = ?').run(adminId, propertyId);
  }
}

function propertyExists(database: SqliteDatabase, propertyId: number): boolean {
  return Boolean(database.prepare('SELECT id FROM properties WHERE id = ?').get(propertyId));
}

function insertAdminUser(
  database: SqliteDatabase,
  admin: { name: string; email: string; passwordHash: string; phone: string | null },
  permissions: AdminPermissions,
  createdAt: string,
): number {
  const result = database
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, phone, is_active, token_version, permissions, created_at)
       VALUES (?, ?, ?, 'admin', ?, 1, 1, ?, ?)`
    )
    .run(admin.name, admin.email, admin.passwordHash, admin.phone, JSON.stringify(permissions), createdAt);
  return Number(result.lastInsertRowid);
}

export interface CreateAdminInput {
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  propertyId: number | null;
  permissions: AdminPermissions;
}

export function createAdmin(database: SqliteDatabase, input: CreateAdminInput): number {
  return withImmediateTransaction(database, () => {
    if (database.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(input.email)) {
      throw new AdminWriteError(ACCOUNT_EXISTS, 409);
    }
    if (input.propertyId !== null && !propertyExists(database, input.propertyId)) {
      throw new AdminWriteError(PROPERTY_NOT_FOUND, 404);
    }
    const adminId = insertAdminUser(database, input, input.permissions, nowIso());
    if (input.propertyId !== null) assignPropertyToAdminOneToOne(database, input.propertyId, adminId);
    return adminId;
  });
}

export interface UpdateAdminInput {
  name: string;
  phone: string | null;
  permissions: AdminPermissions;
  assignment?: { propertyId: number | null };
}

export function updateAdmin(database: SqliteDatabase, adminId: number, input: UpdateAdminInput): void {
  withImmediateTransaction(database, () => {
    const propertyId = input.assignment?.propertyId ?? null;
    if (input.assignment && propertyId !== null && !propertyExists(database, propertyId)) {
      throw new AdminWriteError(PROPERTY_NOT_FOUND, 404);
    }
    const updated = database
      .prepare('UPDATE users SET name = ?, phone = ?, permissions = ? WHERE id = ?')
      .run(input.name, input.phone, JSON.stringify(input.permissions), adminId);
    if (Number(updated.changes) !== 1) throw new AdminWriteError(ADMIN_NOT_FOUND, 404);
    if (input.assignment) assignPropertyToAdminOneToOne(database, propertyId, adminId);
  });
}

export function setAdminActive(database: SqliteDatabase, adminId: number, isActive: boolean): void {
  withImmediateTransaction(database, () => {
    const change = database
      .prepare("UPDATE users SET is_active = ?, token_version = token_version + 1 WHERE id = ? AND role = 'admin'")
      .run(isActive ? 1 : 0, adminId);
    if (Number(change.changes) !== 1) throw new AdminWriteError(ADMIN_NOT_FOUND, 404);
    if (!isActive) {
      database.prepare('UPDATE properties SET admin_id = NULL WHERE admin_id = ?').run(adminId);
    }
  });
}

export function resetAdminAccess(database: SqliteDatabase, adminId: number, passwordHash: string | null): void {
  if (passwordHash) {
    database
      .prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?')
      .run(passwordHash, adminId);
  } else {
    database.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(adminId);
  }
}

export function deleteAdmin(database: SqliteDatabase, adminId: number): void {
  withImmediateTransaction(database, () => {
    if (!database.prepare("SELECT id FROM users WHERE id = ? AND role = 'admin'").get(adminId)) {
      throw new AdminWriteError(ADMIN_NOT_FOUND, 404);
    }
    database.prepare('UPDATE properties SET admin_id = NULL WHERE admin_id = ?').run(adminId);
    const result = database.prepare("DELETE FROM users WHERE id = ? AND role = 'admin'").run(adminId);
    if (Number(result.changes) !== 1) throw new Error('Admin account changed during removal');
  });
}

export interface AdminSignupInput {
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  requestedPropertyId: string;
}

export function submitAdminSignupRequest(
  database: SqliteDatabase,
  input: AdminSignupInput,
): { id: number; action: 're-submitted' | 'submitted' } {
  const now = nowIso();
  return withImmediateTransaction(database, () => {
    if (database.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(input.email)) {
      throw new AdminWriteError(ACCOUNT_EXISTS, 409);
    }

    const existingRequest = database
      .prepare('SELECT id, status FROM admin_signup_requests WHERE LOWER(email) = ?')
      .get(input.email) as { id: number; status: string } | undefined;
    if (existingRequest?.status === 'pending') {
      throw new AdminWriteError('An admin access request for this email is already pending Super Admin approval', 409);
    }

    if (existingRequest) {
      database
        .prepare(`
          UPDATE admin_signup_requests
          SET name = ?, phone = ?, password_hash = ?, requested_property_id = ?, status = 'pending', reviewer_note = NULL, assigned_property_id = NULL, created_at = ?, reviewed_at = NULL
          WHERE id = ?
        `)
        .run(input.name, input.phone, input.passwordHash, input.requestedPropertyId || null, now, existingRequest.id);
      return { id: existingRequest.id, action: 're-submitted' as const };
    }

    const inserted = database
      .prepare(`
        INSERT INTO admin_signup_requests (name, email, phone, password_hash, requested_property_id, status, created_at)
        VALUES (?, ?, ?, ?, ?, 'pending', ?)
      `)
      .run(input.name, input.email, input.phone, input.passwordHash, input.requestedPropertyId || null, now);
    return { id: Number(inserted.lastInsertRowid), action: 'submitted' as const };
  });
}

export function approveAdminSignupRequest(
  database: SqliteDatabase,
  requestId: number,
  input: { propertyId: number | null; permissions: AdminPermissions },
): { id: number; name: string; email: string } {
  return withImmediateTransaction(database, () => {
    const signupReq = database.prepare('SELECT * FROM admin_signup_requests WHERE id = ?').get(requestId) as
      | { name: string; email: string; phone: string; password_hash: string; status: string }
      | undefined;
    if (!signupReq) throw new AdminWriteError(REQUEST_NOT_FOUND, 404);
    if (signupReq.status !== 'pending') throw new AdminWriteError(REQUEST_PROCESSED, 400);
    if (database.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(signupReq.email)) {
      throw new AdminWriteError('An active user already exists for this email', 409);
    }
    if (input.propertyId !== null && !propertyExists(database, input.propertyId)) {
      throw new AdminWriteError(PROPERTY_NOT_FOUND, 404);
    }

    const now = nowIso();
    const adminId = insertAdminUser(
      database,
      { name: signupReq.name, email: signupReq.email, passwordHash: signupReq.password_hash, phone: signupReq.phone },
      input.permissions,
      now,
    );
    if (input.propertyId !== null) assignPropertyToAdminOneToOne(database, input.propertyId, adminId);

    const requestUpdate = database
      .prepare(`
        UPDATE admin_signup_requests
        SET status = 'approved', assigned_property_id = ?, reviewed_at = ?
        WHERE id = ? AND status = 'pending'
      `)
      .run(input.propertyId, now, requestId);
    if (Number(requestUpdate.changes) !== 1) throw new Error('Signup request changed during approval');
    return { id: adminId, name: signupReq.name, email: signupReq.email };
  });
}

export function rejectAdminSignupRequest(
  database: SqliteDatabase,
  requestId: number,
  note: string | null,
): { email: string } {
  return withImmediateTransaction(database, () => {
    const signupReq = database
      .prepare('SELECT email, status FROM admin_signup_requests WHERE id = ?')
      .get(requestId) as { email: string; status: string } | undefined;
    if (!signupReq) throw new AdminWriteError(REQUEST_NOT_FOUND, 404);
    if (signupReq.status !== 'pending') throw new AdminWriteError(REQUEST_PROCESSED, 400);

    const update = database
      .prepare(`
        UPDATE admin_signup_requests
        SET status = 'rejected', reviewer_note = ?, reviewed_at = ?
        WHERE id = ? AND status = 'pending'
      `)
      .run(note, nowIso(), requestId);
    if (Number(update.changes) !== 1) throw new Error('Signup request changed during rejection');
    return { email: signupReq.email };
  });
}
