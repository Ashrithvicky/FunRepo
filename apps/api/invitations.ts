import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { now, nowIso } from './clock.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export const INVITATION_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS tenant_invitations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    code_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    consumed_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_tenant_invitations_property ON tenant_invitations(property_id, id);
`;

const hashCode = (code: string) => createHash('sha256').update(code).digest('hex');
const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export function createInvitation(database: SqliteDatabase, propertyId: number, userId: number, code: string) {
  const timestamp = now();
  const createdAt = timestamp.toISOString();
  const expiresAt = new Date(timestamp.getTime() + INVITATION_LIFETIME_MS).toISOString();
  const result = database.prepare(`
    INSERT INTO tenant_invitations (property_id, created_by, code_hash, created_at, expires_at)
    SELECT id, ?, ?, ?, ? FROM properties WHERE id = ? AND status = 'active'
  `).run(userId, hashCode(code), createdAt, expiresAt, propertyId);
  return Number(result.changes) === 1 ? { id: Number(result.lastInsertRowid), expiresAt } : null;
}

export function listInvitations(database: SqliteDatabase, propertyId: number) {
  return database.prepare(`
    SELECT id, created_at, expires_at, revoked_at, consumed_at
    FROM tenant_invitations WHERE property_id = ? ORDER BY id DESC
  `).all(propertyId);
}

// The caller must consume the code inside the application-submission transaction.
export function consumeInvitation(database: SqliteDatabase, code: string): number | null {
  const timestamp = nowIso();
  const row = database.prepare(`
    UPDATE tenant_invitations SET consumed_at = ?
    WHERE code_hash = ? AND revoked_at IS NULL AND consumed_at IS NULL AND expires_at > ?
      AND EXISTS (SELECT 1 FROM properties WHERE id = tenant_invitations.property_id AND status = 'active')
    RETURNING property_id
  `).get(timestamp, hashCode(code), timestamp);
  if (!row) return null;
  if (typeof row.property_id !== 'number') throw new Error('Invalid invitation property ID');
  return row.property_id;
}

export function revokeInvitation(database: SqliteDatabase, propertyId: number, id: number): 'revoked' | 'not_found' | 'already_revoked' {
  const result = database.prepare(`
    UPDATE tenant_invitations SET revoked_at = ?
    WHERE id = ? AND property_id = ? AND revoked_at IS NULL
  `).run(nowIso(), id, propertyId);
  if (Number(result.changes) === 1) return 'revoked';
  return database.prepare('SELECT id FROM tenant_invitations WHERE id = ? AND property_id = ?').get(id, propertyId)
    ? 'already_revoked'
    : 'not_found';
}
