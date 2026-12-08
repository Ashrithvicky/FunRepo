import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { setClock } from '../clock.ts';
import { INVITATION_SCHEMA_SQL, consumeInvitation, createInvitation, listInvitations, revokeInvitation } from '../invitations.ts';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

describe('property invitations', () => {
  const database = new DatabaseSync(':memory:');
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (id INTEGER PRIMARY KEY);
    CREATE TABLE properties (id INTEGER PRIMARY KEY, status TEXT NOT NULL);
    INSERT INTO users VALUES (1);
    INSERT INTO properties VALUES (10, 'active'), (20, 'archived');
    ${INVITATION_SCHEMA_SQL}
  `);
  afterEach(() => {
    setClock(null);
    database.exec('DELETE FROM tenant_invitations');
  });
  afterAll(() => database.close());

  it('stores only a hash and expires exactly seven days after creation', () => {
    setClock(() => new Date('2030-01-01T10:00:00.000Z'));
    const secret = 'single-use-invitation-secret';
    const result = createInvitation(database, 10, 1, secret);
    expect(result).toMatchObject({ expiresAt: '2030-01-08T10:00:00.000Z' });
    const row = database.prepare('SELECT code_hash FROM tenant_invitations WHERE id = ?').get(result!.id);
    expect(row?.code_hash).toBe(createHash('sha256').update(secret).digest('hex'));
    expect(JSON.stringify(listInvitations(database, 10))).not.toContain(secret);
    expect(JSON.stringify(listInvitations(database, 10))).not.toContain('code_hash');
  });

  it('rejects archived properties and only revokes the matching property invitation once', () => {
    setClock(() => new Date('2030-01-01T10:00:00.000Z'));
    expect(createInvitation(database, 20, 1, 'archived-code')).toBeNull();
    const invitation = createInvitation(database, 10, 1, 'active-code')!;
    expect(revokeInvitation(database, 20, invitation.id)).toBe('not_found');
    expect(revokeInvitation(database, 10, invitation.id)).toBe('revoked');
    expect(revokeInvitation(database, 10, invitation.id)).toBe('already_revoked');
    expect(listInvitations(database, 10)[0]).toMatchObject({ revoked_at: '2030-01-01T10:00:00.000Z' });
  });

  it('consumes an active code only once and can roll back with an application transaction', () => {
    setClock(() => new Date('2030-01-01T10:00:00.000Z'));
    const invitation = createInvitation(database, 10, 1, 'application-code')!;
    expect(consumeInvitation(database, 'unknown-code')).toBeNull();
    database.exec('BEGIN IMMEDIATE');
    expect(consumeInvitation(database, 'application-code')).toBe(10);
    database.exec('ROLLBACK');
    expect(consumeInvitation(database, 'application-code')).toBe(10);
    expect(consumeInvitation(database, 'application-code')).toBeNull();
    expect(revokeInvitation(database, 10, invitation.id)).toBe('revoked');
    expect(listInvitations(database, 10)[0]).toMatchObject({
      consumed_at: '2030-01-01T10:00:00.000Z',
      revoked_at: '2030-01-01T10:00:00.000Z',
    });
  });

  it('rejects revoked, expired and subsequently archived property codes', () => {
    setClock(() => new Date('2030-01-01T10:00:00.000Z'));
    const revoked = createInvitation(database, 10, 1, 'revoked-code')!;
    createInvitation(database, 10, 1, 'expired-code');
    createInvitation(database, 10, 1, 'archived-code');
    revokeInvitation(database, 10, revoked.id);
    expect(consumeInvitation(database, 'revoked-code')).toBeNull();
    database.exec("UPDATE properties SET status = 'archived' WHERE id = 10");
    expect(consumeInvitation(database, 'archived-code')).toBeNull();
    database.exec("UPDATE properties SET status = 'active' WHERE id = 10");
    setClock(() => new Date('2030-01-08T10:00:00.000Z'));
    expect(consumeInvitation(database, 'expired-code')).toBeNull();
  });
});
