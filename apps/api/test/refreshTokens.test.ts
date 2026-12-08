import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { setClock } from '../clock.ts';
import {
  findRefreshToken,
  hashRefreshToken,
  issueRefreshToken,
  purgeExpiredRefreshTokens,
  revokeAllForUser,
  revokeRefreshToken,
  rotateRefreshToken,
} from '../refreshTokens.ts';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
type TestDatabase = InstanceType<typeof DatabaseSync>;

const TTL_DAYS = 30;
let database: TestDatabase;

beforeEach(() => {
  database = new DatabaseSync(':memory:');
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (id INTEGER PRIMARY KEY, token_version INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE refresh_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      family_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      token_version INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked_at TEXT,
      replaced_by_id INTEGER,
      user_agent TEXT,
      ip TEXT
    );
    INSERT INTO users (id) VALUES (1), (2);
  `);
});

afterEach(() => {
  setClock(null);
  database.close();
});

const issue = (userId = 1) => issueRefreshToken(database, { userId, tokenVersion: 1, ttlDays: TTL_DAYS });
const rotate = (token: string, currentTokenVersion = 1) =>
  rotateRefreshToken(database, token, { currentTokenVersion, ttlDays: TTL_DAYS });

describe('refresh token repository', () => {
  it('stores only the SHA-256 hash of an opaque token', () => {
    const issued = issue();
    expect(issued.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const rows = database.prepare('SELECT token_hash FROM refresh_tokens').all() as Array<{ token_hash: string }>;
    expect(rows).toEqual([{ token_hash: hashRefreshToken(issued.token) }]);
    expect(rows[0].token_hash).not.toContain(issued.token);
  });

  it('rotates within the same family and revokes the presented token', () => {
    const first = issue();
    const result = rotate(first.token);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.issued.familyId).toBe(first.familyId);
    expect(result.issued.token).not.toBe(first.token);
    const old = database.prepare('SELECT revoked_at, replaced_by_id FROM refresh_tokens WHERE id = ?').get(first.id) as {
      revoked_at: string | null;
      replaced_by_id: number | null;
    };
    expect(old.revoked_at).not.toBeNull();
    expect(old.replaced_by_id).toBe(result.issued.id);
  });

  it('revokes the whole family when a rotated token is reused', () => {
    const first = issue();
    const second = rotate(first.token);
    if (second.status !== 'ok') throw new Error('rotation failed');
    expect(rotate(first.token)).toEqual({ status: 'reuse', userId: 1 });
    expect(findRefreshToken(database, second.issued.token)?.revoked_at).not.toBeNull();
    expect(rotate(second.issued.token).status).toBe('reuse');
  });

  it('rejects unknown tokens, stale token versions and expired tokens', () => {
    expect(rotate('does-not-exist').status).toBe('invalid');

    const stale = issue();
    expect(rotate(stale.token, 2).status).toBe('invalid');
    expect(findRefreshToken(database, stale.token)?.revoked_at).not.toBeNull();

    const expiring = issue();
    setClock(() => new Date(Date.now() + (TTL_DAYS + 1) * 86_400_000));
    expect(rotate(expiring.token).status).toBe('invalid');
  });

  it('revokes by token family and for all of a user, and cascades on user deletion', () => {
    const a = issue(1);
    const b = issue(1);
    const other = issue(2);
    expect(revokeRefreshToken(database, a.token)).toBe(true);
    expect(revokeRefreshToken(database, 'unknown')).toBe(false);
    expect(findRefreshToken(database, a.token)?.revoked_at).not.toBeNull();
    expect(findRefreshToken(database, b.token)?.revoked_at).toBeNull();

    revokeAllForUser(database, 1);
    expect(findRefreshToken(database, b.token)?.revoked_at).not.toBeNull();
    expect(findRefreshToken(database, other.token)?.revoked_at).toBeNull();

    database.prepare('DELETE FROM users WHERE id = 2').run();
    expect(findRefreshToken(database, other.token)).toBeUndefined();
  });

  it('purges expired and long-revoked tokens only', () => {
    const live = issue();
    const revoked = issue();
    revokeRefreshToken(database, revoked.token);
    expect(purgeExpiredRefreshTokens(database)).toBe(0);

    setClock(() => new Date(Date.now() + 8 * 86_400_000));
    expect(purgeExpiredRefreshTokens(database)).toBe(1);
    expect(findRefreshToken(database, live.token)).toBeDefined();

    setClock(() => new Date(Date.now() + (TTL_DAYS + 1) * 86_400_000));
    expect(purgeExpiredRefreshTokens(database)).toBe(1);
    expect(findRefreshToken(database, live.token)).toBeUndefined();
  });
});
