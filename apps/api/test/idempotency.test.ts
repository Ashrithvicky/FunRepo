import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import {
  IDEMPOTENCY_SCHEMA_SQL,
  IDEMPOTENCY_TTL_MS,
  deleteExpiredIdempotencyKeys,
  findIdempotencyKey,
  saveIdempotencyKey,
} from '../idempotency.ts';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

function createDatabase() {
  const database = new DatabaseSync(':memory:');
  database.exec(IDEMPOTENCY_SCHEMA_SQL);
  return database;
}

const record = {
  userId: 1,
  key: 'key-12345678',
  method: 'POST',
  path: '/tenant/payments',
  requestHash: 'abc',
  statusCode: 201,
  responseBody: '{"id":1}',
};
const T0 = '2030-01-01T00:00:00.000Z';

describe('idempotency repository', () => {
  it('stores once per user and key and finds it again', () => {
    const database = createDatabase();
    expect(saveIdempotencyKey(database, record, T0)).toBe(true);
    expect(saveIdempotencyKey(database, { ...record, statusCode: 200 }, T0)).toBe(false);
    expect(findIdempotencyKey(database, 1, record.key, T0)?.status_code).toBe(201);
    expect(findIdempotencyKey(database, 2, record.key, T0)).toBeUndefined();
    expect(saveIdempotencyKey(database, { ...record, userId: 2 }, T0)).toBe(true);
  });

  it('expires keys after 24 hours on lookup and on bulk purge', () => {
    const database = createDatabase();
    saveIdempotencyKey(database, record, T0);
    saveIdempotencyKey(database, { ...record, key: 'other-key-1234' }, T0);
    const justInside = new Date(Date.parse(T0) + IDEMPOTENCY_TTL_MS - 1000).toISOString();
    const outside = new Date(Date.parse(T0) + IDEMPOTENCY_TTL_MS + 1000).toISOString();

    expect(findIdempotencyKey(database, 1, record.key, justInside)).toBeDefined();
    expect(findIdempotencyKey(database, 1, record.key, outside)).toBeUndefined();
    expect(deleteExpiredIdempotencyKeys(database, outside)).toBe(1);
    expect(saveIdempotencyKey(database, record, outside)).toBe(true);
  });
});
