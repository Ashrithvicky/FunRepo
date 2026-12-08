import { DatabaseSync } from 'node:sqlite';
import { revokeAllForUser } from './refreshTokens.ts';
import { withImmediateTransaction } from './transactions.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export interface UserCredentials {
  password_hash: string;
  token_version: number;
}

export function updateUserProfile(
  database: SqliteDatabase,
  userId: number,
  profile: { name: string; phone: string },
): void {
  withImmediateTransaction(database, () => {
    database.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(profile.name, profile.phone, userId);
    database.prepare("UPDATE tenants SET name = ?, phone = ? WHERE user_id = ? AND status = 'active'")
      .run(profile.name, profile.phone, userId);
  });
}

export function getUserCredentials(database: SqliteDatabase, userId: number): UserCredentials | undefined {
  return database
    .prepare('SELECT password_hash, token_version FROM users WHERE id = ?')
    .get(userId) as UserCredentials | undefined;
}

export function setUserPassword(
  database: SqliteDatabase,
  userId: number,
  passwordHash: string,
  tokenVersion: number,
): void {
  withImmediateTransaction(database, () => {
    database
      .prepare('UPDATE users SET password_hash = ?, token_version = ? WHERE id = ?')
      .run(passwordHash, tokenVersion, userId);
    revokeAllForUser(database, userId);
  });
}

export function resetTenantUserPassword(database: SqliteDatabase, userId: number, passwordHash: string): void {
  withImmediateTransaction(database, () => {
    database
      .prepare("UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ? AND role = 'tenant'")
      .run(passwordHash, userId);
    revokeAllForUser(database, userId);
  });
}

/** Invalidates every access token and refresh token of the user; returns the new token version. */
export function revokeAllSessions(database: SqliteDatabase, userId: number): number {
  return withImmediateTransaction(database, () => {
    database.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(userId);
    revokeAllForUser(database, userId);
    const row = database.prepare('SELECT token_version FROM users WHERE id = ?').get(userId) as
      | { token_version: number }
      | undefined;
    return Number(row?.token_version ?? 1);
  });
}
