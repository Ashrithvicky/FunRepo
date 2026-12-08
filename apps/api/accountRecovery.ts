import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { now, nowIso } from './clock.ts';
import { withImmediateTransaction } from './transactions.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export const RECOVERY_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    used_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id, id);
`;

const CODE_LIFETIME_MS = 30 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const hashCode = (code: string) => createHash('sha256').update(code).digest('hex');

/** Returns true when a code was stored for an active account; callers must respond identically either way. */
export function createResetCode(database: SqliteDatabase, email: string, code: string): boolean {
  return withImmediateTransaction(database, () => {
    const user = database.prepare('SELECT id FROM users WHERE LOWER(email) = ? AND is_active = 1').get(email.trim().toLowerCase());
    if (!user) return false;
    const timestamp = nowIso();
    database.prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(timestamp, user.id);
    database.prepare('INSERT INTO password_resets (user_id, code_hash, expires_at, created_at) VALUES (?, ?, ?, ?)')
      .run(user.id, hashCode(code), new Date(now().getTime() + CODE_LIFETIME_MS).toISOString(), timestamp);
    return true;
  });
}

/** Sets the new password hash and returns the user id, or null when the code is wrong, expired, used or locked. */
export function consumeResetCode(database: SqliteDatabase, email: string, code: string, passwordHash: string): number | null {
  return withImmediateTransaction(database, () => {
    const timestamp = nowIso();
    const row = database.prepare(`
      SELECT r.id, r.user_id, r.code_hash, r.attempts, u.token_version
      FROM password_resets r JOIN users u ON u.id = r.user_id
      WHERE LOWER(u.email) = ? AND u.is_active = 1 AND r.used_at IS NULL AND r.expires_at > ?
      ORDER BY r.id DESC LIMIT 1
    `).get(email.trim().toLowerCase(), timestamp);
    if (!row || Number(row.attempts) >= MAX_ATTEMPTS) return null;
    if (row.code_hash !== hashCode(code)) {
      database.prepare('UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?').run(row.id);
      return null;
    }
    database.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(timestamp, row.id);
    database.prepare('UPDATE users SET password_hash = ?, token_version = ? WHERE id = ?')
      .run(passwordHash, Number(row.token_version) + 1, row.user_id);
    return Number(row.user_id);
  });
}
