import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { now, nowIso } from './clock.ts';
import { consumeInvitation } from './invitations.ts';
import { insertTenantRecord } from './tenants.ts';
import { withImmediateTransaction } from './transactions.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export const APPLICATION_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS tenant_applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    id_type TEXT NOT NULL,
    id_detail TEXT NOT NULL,
    email_token_hash TEXT,
    email_token_expires_at TEXT,
    email_verified_at TEXT,
    identity_verified_at TEXT,
    identity_verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
    review_note TEXT,
    reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    reviewed_at TEXT,
    tenant_id INTEGER,
    created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_tenant_applications_pending_email
    ON tenant_applications(email) WHERE status = 'pending';
  CREATE INDEX IF NOT EXISTS idx_tenant_applications_property ON tenant_applications(property_id, id);
`;

const EMAIL_TOKEN_LIFETIME_MS = 24 * 60 * 60 * 1000;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export class ApplicationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'ApplicationError';
    this.statusCode = statusCode;
  }
}

export interface ApplicationInput {
  code: string;
  name: string;
  phone: string;
  email: string;
  passwordHash: string;
  idType: string;
  idDetail: string;
}

export interface Placement {
  roomId: number;
  bedId: number;
  rent: number;
  deposit: number;
  joinedDate: string;
}

const tokenExpiry = () => new Date(now().getTime() + EMAIL_TOKEN_LIFETIME_MS).toISOString();

// Invitation consumption and the application insert share one transaction.
export function submitApplication(database: SqliteDatabase, input: ApplicationInput, emailToken: string) {
  const email = input.email.trim().toLowerCase();
  return withImmediateTransaction(database, () => {
    // Identical message for both conflicts so the endpoint does not reveal which emails have accounts.
    const conflict = database.prepare(`
      SELECT 1 FROM users WHERE LOWER(email) = ?
      UNION ALL SELECT 1 FROM tenant_applications WHERE email = ? AND status = 'pending'
    `).get(email, email);
    if (conflict) throw new ApplicationError('Unable to submit an application with these details', 409);

    const propertyId = consumeInvitation(database, input.code);
    if (propertyId === null) throw new ApplicationError('Invitation code is invalid or expired', 400);

    const result = database.prepare(`
      INSERT INTO tenant_applications (
        property_id, name, phone, email, password_hash, id_type, id_detail,
        email_token_hash, email_token_expires_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(propertyId, input.name, input.phone, email, input.passwordHash, input.idType, input.idDetail,
      hashToken(emailToken), tokenExpiry(), nowIso());
    return { id: Number(result.lastInsertRowid), propertyId };
  });
}

export function verifyApplicationEmail(database: SqliteDatabase, id: number, token: string): boolean {
  const timestamp = nowIso();
  const result = database.prepare(`
    UPDATE tenant_applications
    SET email_verified_at = ?, email_token_hash = NULL, email_token_expires_at = NULL
    WHERE id = ? AND status = 'pending' AND email_verified_at IS NULL
      AND email_token_hash = ? AND email_token_expires_at > ?
  `).run(timestamp, id, hashToken(token), timestamp);
  return Number(result.changes) === 1;
}

/** Replaces the verification token; returns the application id, or null when nothing is awaiting verification. */
export function reissueEmailToken(database: SqliteDatabase, email: string, token: string): number | null {
  const row = database.prepare(`
    UPDATE tenant_applications SET email_token_hash = ?, email_token_expires_at = ?
    WHERE email = ? AND status = 'pending' AND email_verified_at IS NULL
    RETURNING id
  `).get(hashToken(token), tokenExpiry(), email.trim().toLowerCase());
  return row ? Number(row.id) : null;
}

export function listApplications(database: SqliteDatabase, propertyId: number) {
  return database.prepare(`
    SELECT id, name, phone, email, id_type, id_detail, status, email_verified_at, identity_verified_at,
           review_note, reviewed_at, tenant_id, created_at
    FROM tenant_applications WHERE property_id = ?
    ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, id DESC
  `).all(propertyId);
}

export function markIdentityVerified(database: SqliteDatabase, propertyId: number, id: number, userId: number): boolean {
  const result = database.prepare(`
    UPDATE tenant_applications SET identity_verified_at = ?, identity_verified_by = ?
    WHERE id = ? AND property_id = ? AND status = 'pending' AND identity_verified_at IS NULL
  `).run(nowIso(), userId, id, propertyId);
  return Number(result.changes) === 1;
}

interface PendingRow {
  name: string;
  phone: string;
  email: string;
  password_hash: string;
  id_type: string;
  id_detail: string;
  status: string;
  email_verified_at: string | null;
  identity_verified_at: string | null;
}

function loadApplication(database: SqliteDatabase, propertyId: number, id: number): PendingRow {
  const row = database.prepare('SELECT * FROM tenant_applications WHERE id = ? AND property_id = ?').get(id, propertyId);
  if (!row) throw new ApplicationError('Application not found', 404);
  if (row.status !== 'pending') throw new ApplicationError('Application has already been reviewed', 409);
  return row as unknown as PendingRow;
}

export function approveApplication(database: SqliteDatabase, propertyId: number, id: number, reviewerId: number, placement: Placement) {
  return withImmediateTransaction(database, () => {
    const application = loadApplication(database, propertyId, id);
    if (!application.email_verified_at) throw new ApplicationError('The applicant has not verified their email', 409);
    if (!application.identity_verified_at) throw new ApplicationError('Identity has not been verified', 409);

    const timestamp = nowIso();
    // No account linking by email: an account created since submission is a conflict.
    if (database.prepare('SELECT 1 FROM users WHERE LOWER(email) = ?').get(application.email)) {
      throw new ApplicationError('An account already exists for this email', 409);
    }
    database.prepare(`
      INSERT INTO users (name, email, password_hash, role, phone, created_at) VALUES (?, ?, ?, 'tenant', ?, ?)
    `).run(application.name, application.email, application.password_hash, application.phone, timestamp);

    const created = insertTenantRecord(database, {
      propertyId,
      ...placement,
      name: application.name,
      phone: application.phone,
      email: application.email,
      createPortalAccount: true,
      idType: application.id_type,
      idDetail: application.id_detail,
      emergencyName: '',
      emergencyPhone: '',
      shareContact: false,
    });
    database.prepare(`
      UPDATE tenant_applications SET status = 'approved', reviewed_by = ?, reviewed_at = ?, tenant_id = ?, password_hash = ''
      WHERE id = ?
    `).run(reviewerId, timestamp, created.tenantId, id);
    return created;
  });
}

export function rejectApplication(database: SqliteDatabase, propertyId: number, id: number, reviewerId: number, note: string): void {
  withImmediateTransaction(database, () => {
    loadApplication(database, propertyId, id);
    database.prepare(`
      UPDATE tenant_applications SET status = 'rejected', review_note = ?, reviewed_by = ?, reviewed_at = ?, password_hash = ''
      WHERE id = ?
    `).run(note, reviewerId, nowIso(), id);
  });
}
