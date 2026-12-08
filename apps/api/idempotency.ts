import { DatabaseSync } from 'node:sqlite';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export const IDEMPOTENCY_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS idempotency_keys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    key TEXT NOT NULL,
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    status_code INTEGER NOT NULL,
    response_body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, key)
  );
  CREATE INDEX IF NOT EXISTS idx_idempotency_created ON idempotency_keys(created_at);
`;

export interface StoredIdempotencyKey {
  method: string;
  path: string;
  request_hash: string;
  status_code: number;
  response_body: string;
}

export interface IdempotencyRecord {
  userId: number;
  key: string;
  method: string;
  path: string;
  requestHash: string;
  statusCode: number;
  responseBody: string;
}

export function deleteExpiredIdempotencyKeys(database: SqliteDatabase, nowIso: string): number {
  const cutoff = new Date(Date.parse(nowIso) - IDEMPOTENCY_TTL_MS).toISOString();
  const result = database.prepare('DELETE FROM idempotency_keys WHERE created_at < ?').run(cutoff);
  return Number(result.changes);
}

// Expired rows are removed on lookup so a reused key after 24h behaves like a first use.
export function findIdempotencyKey(
  database: SqliteDatabase,
  userId: number,
  key: string,
  nowIso: string,
): StoredIdempotencyKey | undefined {
  const cutoff = new Date(Date.parse(nowIso) - IDEMPOTENCY_TTL_MS).toISOString();
  database.prepare('DELETE FROM idempotency_keys WHERE user_id = ? AND key = ? AND created_at < ?').run(userId, key, cutoff);
  return database
    .prepare(
      'SELECT method, path, request_hash, status_code, response_body FROM idempotency_keys WHERE user_id = ? AND key = ?',
    )
    .get(userId, key) as StoredIdempotencyKey | undefined;
}

export function saveIdempotencyKey(database: SqliteDatabase, record: IdempotencyRecord, nowIso: string): boolean {
  const result = database
    .prepare(
      `INSERT OR IGNORE INTO idempotency_keys
        (user_id, key, method, path, request_hash, status_code, response_body, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      record.userId,
      record.key,
      record.method,
      record.path,
      record.requestHash,
      record.statusCode,
      record.responseBody,
      nowIso,
    );
  return Number(result.changes) === 1;
}
