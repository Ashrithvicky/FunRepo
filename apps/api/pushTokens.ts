import type { DatabaseSync } from 'node:sqlite';
import { nowIso } from './clock.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export const PUSH_TOKEN_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS device_push_tokens (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    platform TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_device_push_tokens_user ON device_push_tokens(user_id);
`;

// A device token belongs to whoever signed in on that device last.
export function savePushToken(database: SqliteDatabase, userId: number, token: string, platform: string): void {
  database.prepare(`
    INSERT INTO device_push_tokens (token, user_id, platform, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform, updated_at = excluded.updated_at
  `).run(token, userId, platform, nowIso());
}

export function removePushToken(database: SqliteDatabase, userId: number, token: string): void {
  database.prepare('DELETE FROM device_push_tokens WHERE token = ? AND user_id = ?').run(token, userId);
}

export function getUserPushTokens(database: SqliteDatabase, userId: number): string[] {
  return database.prepare('SELECT token FROM device_push_tokens WHERE user_id = ?').all(userId).map((row) => String(row.token));
}
