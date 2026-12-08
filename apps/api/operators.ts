import { createHmac } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { nowIso } from './clock.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export const OPERATOR_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS platform_operators (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    token_version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS app_deletion_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
    review_note TEXT,
    reviewed_by INTEGER REFERENCES platform_operators(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    reviewed_at TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_app_deletion_one_pending
    ON app_deletion_requests(user_id) WHERE status = 'pending';
`;

/** Operator tokens use a key derived from the JWT secret, so tenant/admin tokens never verify as operator tokens. */
export const operatorTokenKey = (jwtSecret: string) =>
  createHmac('sha256', jwtSecret).update('staydesk-platform-operator-v1').digest('hex');

export const OPERATOR_AUDIENCE = 'operator';

export interface OperatorRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  is_active: number;
  token_version: number;
}

export function findOperatorByEmail(database: SqliteDatabase, email: string) {
  return database.prepare('SELECT * FROM platform_operators WHERE email = ?').get(email.trim().toLowerCase()) as OperatorRow | undefined;
}

export function findOperatorById(database: SqliteDatabase, id: number) {
  return database.prepare('SELECT * FROM platform_operators WHERE id = ?').get(id) as OperatorRow | undefined;
}

/** Returns false if the email is already an operator. */
export function createOperator(database: SqliteDatabase, input: { name: string; email: string; passwordHash: string }): boolean {
  const result = database.prepare(`
    INSERT OR IGNORE INTO platform_operators (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)
  `).run(input.name, input.email.trim().toLowerCase(), input.passwordHash, nowIso());
  return Number(result.changes) === 1;
}

export function getPlatformOverview(database: SqliteDatabase) {
  const count = (sql: string) => Number((database.prepare(sql).get() as { n: number }).n);
  const properties = database.prepare(`
    SELECT p.id, p.name, p.city, p.status,
      (SELECT COUNT(*) FROM rooms r JOIN beds b ON b.room_id = r.id WHERE r.property_id = p.id) AS total_beds,
      (SELECT COUNT(*) FROM rooms r JOIN beds b ON b.room_id = r.id WHERE r.property_id = p.id AND b.status = 'occupied') AS occupied_beds,
      (SELECT COUNT(*) FROM tenants t WHERE t.property_id = p.id AND t.status = 'active') AS active_tenants
    FROM properties p ORDER BY p.id
  `).all();
  return {
    totals: {
      properties: count("SELECT COUNT(*) AS n FROM properties WHERE status = 'active'"),
      archivedProperties: count("SELECT COUNT(*) AS n FROM properties WHERE status = 'archived'"),
      admins: count("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND is_active = 1"),
      activeTenants: count("SELECT COUNT(*) AS n FROM tenants WHERE status = 'active'"),
      pendingAppDeletionRequests: count("SELECT COUNT(*) AS n FROM app_deletion_requests WHERE status = 'pending'"),
    },
    properties,
  };
}

export function createAppDeletionRequest(database: SqliteDatabase, userId: number, reason: string): number | null {
  const result = database.prepare(`
    INSERT INTO app_deletion_requests (user_id, reason, created_at)
    SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM app_deletion_requests WHERE user_id = ? AND status = 'pending')
  `).run(userId, reason, nowIso(), userId);
  return Number(result.changes) === 1 ? Number(result.lastInsertRowid) : null;
}

export function getOwnAppDeletionRequests(database: SqliteDatabase, userId: number) {
  return database.prepare(`
    SELECT id, reason, status, review_note, created_at, reviewed_at
    FROM app_deletion_requests WHERE user_id = ? ORDER BY id DESC
  `).all(userId);
}

export function getAppDeletionQueue(database: SqliteDatabase) {
  return database.prepare(`
    SELECT r.id, r.user_id, u.name AS user_name, u.email AS user_email, r.reason, r.status,
           r.review_note, r.created_at, r.reviewed_at
    FROM app_deletion_requests r LEFT JOIN users u ON u.id = r.user_id
    ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.id DESC
  `).all();
}

export function reviewAppDeletionRequest(
  database: SqliteDatabase,
  requestId: number,
  operatorId: number,
  decision: 'approve' | 'reject',
  note: string,
): 'reviewed' | 'not_found' | 'already_reviewed' {
  const result = database.prepare(`
    UPDATE app_deletion_requests SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ?
    WHERE id = ? AND status = 'pending'
  `).run(decision === 'approve' ? 'approved' : 'rejected', note, operatorId, nowIso(), requestId);
  if (Number(result.changes) === 1) return 'reviewed';
  return database.prepare('SELECT id FROM app_deletion_requests WHERE id = ?').get(requestId) ? 'already_reviewed' : 'not_found';
}
