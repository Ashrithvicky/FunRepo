import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { now, nowIso } from './clock.ts';
import { withImmediateTransaction } from './transactions.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export interface RefreshTokenMeta {
  userAgent?: string | null;
  ip?: string | null;
}

export interface RefreshTokenRecord {
  id: number;
  user_id: number;
  family_id: string;
  token_version: number;
  expires_at: string;
  revoked_at: string | null;
}

export interface IssuedRefreshToken {
  token: string;
  id: number;
  familyId: string;
  expiresAt: string;
}

export type RotateResult =
  | { status: 'ok'; userId: number; tokenVersion: number; issued: IssuedRefreshToken }
  | { status: 'invalid' }
  | { status: 'reuse'; userId: number };

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function expiryIso(ttlDays: number): string {
  return new Date(now().getTime() + ttlDays * 86_400_000).toISOString();
}

function insertToken(
  database: SqliteDatabase,
  input: { userId: number; familyId: string; tokenVersion: number; ttlDays: number } & RefreshTokenMeta,
): IssuedRefreshToken {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = expiryIso(input.ttlDays);
  const result = database
    .prepare(
      `INSERT INTO refresh_tokens (user_id, family_id, token_hash, token_version, expires_at, created_at, user_agent, ip)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.userId,
      input.familyId,
      hashRefreshToken(token),
      input.tokenVersion,
      expiresAt,
      nowIso(),
      input.userAgent?.slice(0, 300) ?? null,
      input.ip ?? null,
    );
  return { token, id: Number(result.lastInsertRowid), familyId: input.familyId, expiresAt };
}

/** Starts a new token family (sign-in, password change). */
export function issueRefreshToken(
  database: SqliteDatabase,
  input: { userId: number; tokenVersion: number; ttlDays: number } & RefreshTokenMeta,
): IssuedRefreshToken {
  return insertToken(database, { ...input, familyId: randomUUID() });
}

export function findRefreshToken(database: SqliteDatabase, token: string): RefreshTokenRecord | undefined {
  return database
    .prepare(
      'SELECT id, user_id, family_id, token_version, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ?',
    )
    .get(hashRefreshToken(token)) as RefreshTokenRecord | undefined;
}

export function revokeFamily(database: SqliteDatabase, familyId: string): void {
  database
    .prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL')
    .run(nowIso(), familyId);
}

/** Revokes the family of the presented token. Returns false when the token is unknown. */
export function revokeRefreshToken(database: SqliteDatabase, token: string): boolean {
  const record = findRefreshToken(database, token);
  if (!record) return false;
  revokeFamily(database, record.family_id);
  return true;
}

export function revokeAllForUser(database: SqliteDatabase, userId: number): void {
  database
    .prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
    .run(nowIso(), userId);
}

/**
 * Exchanges a refresh token for a new one in the same family. Presenting an already
 * rotated/revoked token revokes the whole family (reuse detection). The caller must
 * verify the user's current state (active, tenant stay) before calling.
 */
export function rotateRefreshToken(
  database: SqliteDatabase,
  token: string,
  input: { currentTokenVersion: number; ttlDays: number } & RefreshTokenMeta,
): RotateResult {
  return withImmediateTransaction(database, (): RotateResult => {
    const record = findRefreshToken(database, token);
    if (!record) return { status: 'invalid' };
    if (record.revoked_at) {
      revokeFamily(database, record.family_id);
      return { status: 'reuse', userId: record.user_id };
    }
    if (record.expires_at <= nowIso() || record.token_version !== input.currentTokenVersion) {
      revokeFamily(database, record.family_id);
      return { status: 'invalid' };
    }
    const issued = insertToken(database, {
      userId: record.user_id,
      familyId: record.family_id,
      tokenVersion: record.token_version,
      ttlDays: input.ttlDays,
      userAgent: input.userAgent,
      ip: input.ip,
    });
    database
      .prepare('UPDATE refresh_tokens SET revoked_at = ?, replaced_by_id = ? WHERE id = ?')
      .run(nowIso(), issued.id, record.id);
    return { status: 'ok', userId: record.user_id, tokenVersion: record.token_version, issued };
  });
}

/** Deletes expired rows and revoked rows older than the retention window. */
export function purgeExpiredRefreshTokens(database: SqliteDatabase, revokedRetentionDays = 7): number {
  const cutoff = new Date(now().getTime() - revokedRetentionDays * 86_400_000).toISOString();
  const result = database
    .prepare('DELETE FROM refresh_tokens WHERE expires_at <= ? OR (revoked_at IS NOT NULL AND revoked_at <= ?)')
    .run(nowIso(), cutoff);
  return Number(result.changes);
}
