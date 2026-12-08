import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setClock } from '../clock.ts';
import { RECOVERY_SCHEMA_SQL, consumeResetCode, createResetCode } from '../accountRecovery.ts';
import { PUSH_TOKEN_SCHEMA_SQL, getUserPushTokens, removePushToken, savePushToken } from '../pushTokens.ts';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

function setup() {
  const database = new DatabaseSync(':memory:');
  database.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT NOT NULL, password_hash TEXT NOT NULL, is_active INTEGER NOT NULL DEFAULT 1, token_version INTEGER NOT NULL DEFAULT 1);
    INSERT INTO users VALUES (1, 'a@example.test', 'old', 1, 1), (2, 'b@example.test', 'old', 0, 1), (3, 'c@example.test', 'old', 1, 1);
    ${RECOVERY_SCHEMA_SQL}
    ${PUSH_TOKEN_SCHEMA_SQL}
  `);
  return database;
}

describe('password recovery codes', () => {
  let database: ReturnType<typeof setup>;
  beforeEach(() => {
    setClock(() => new Date('2030-01-01T10:00:00.000Z'));
    database = setup();
  });
  afterEach(() => {
    setClock(null);
    database.close();
  });

  it('only issues codes for active accounts and stores a hash', () => {
    expect(createResetCode(database, 'missing@example.test', '11111111')).toBe(false);
    expect(createResetCode(database, 'B@example.test', '11111111')).toBe(false);
    expect(createResetCode(database, 'A@example.test', '12345678')).toBe(true);
    expect(JSON.stringify(database.prepare('SELECT * FROM password_resets').all())).not.toContain('12345678');
  });

  it('resets once with the right code, bumping the token version', () => {
    createResetCode(database, 'a@example.test', '12345678');
    expect(consumeResetCode(database, 'a@example.test', '00000000', 'new')).toBeNull();
    expect(consumeResetCode(database, 'a@example.test', '12345678', 'new')).toBe(1);
    expect(database.prepare('SELECT password_hash, token_version FROM users WHERE id = 1').get()).toEqual({ password_hash: 'new', token_version: 2 });
    expect(consumeResetCode(database, 'a@example.test', '12345678', 'again')).toBeNull();
  });

  it('expires after 30 minutes and locks after five wrong attempts', () => {
    createResetCode(database, 'a@example.test', '12345678');
    setClock(() => new Date('2030-01-01T10:30:01.000Z'));
    expect(consumeResetCode(database, 'a@example.test', '12345678', 'new')).toBeNull();

    setClock(() => new Date('2030-01-01T11:00:00.000Z'));
    createResetCode(database, 'c@example.test', '87654321');
    for (let i = 0; i < 5; i++) consumeResetCode(database, 'c@example.test', '00000000', 'new');
    expect(consumeResetCode(database, 'c@example.test', '87654321', 'new')).toBeNull();
  });

  it('invalidates an earlier code when a new one is requested', () => {
    createResetCode(database, 'a@example.test', '11111111');
    createResetCode(database, 'a@example.test', '22222222');
    expect(consumeResetCode(database, 'a@example.test', '11111111', 'new')).toBeNull();
    expect(consumeResetCode(database, 'a@example.test', '22222222', 'new')).toBe(1);
  });
});

describe('push tokens', () => {
  it('moves a token to the latest user and supports removal', () => {
    const database = setup();
    savePushToken(database, 1, 'ExponentPushToken[abc]', 'android');
    savePushToken(database, 3, 'ExponentPushToken[abc]', 'android');
    expect(getUserPushTokens(database, 1)).toEqual([]);
    expect(getUserPushTokens(database, 3)).toEqual(['ExponentPushToken[abc]']);
    removePushToken(database, 1, 'ExponentPushToken[abc]');
    expect(getUserPushTokens(database, 3)).toHaveLength(1);
    removePushToken(database, 3, 'ExponentPushToken[abc]');
    expect(getUserPushTokens(database, 3)).toEqual([]);
    database.close();
  });
});
