import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setClock } from '../clock.ts';
import { INVITATION_SCHEMA_SQL, createInvitation, listInvitations, revokeInvitation } from '../invitations.ts';
import {
  APPLICATION_SCHEMA_SQL,
  ApplicationError,
  approveApplication,
  listApplications,
  markIdentityVerified,
  rejectApplication,
  reissueEmailToken,
  submitApplication,
  verifyApplicationEmail,
} from '../applications.ts';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');

const applicant = { name: 'Asha', phone: '9000000001', email: 'Asha@Example.test', passwordHash: 'hash', idType: 'Aadhaar', idDetail: 'XXXX-1234' };
const placement = { roomId: 1, bedId: 1, rent: 6500, deposit: 5000, joinedDate: '2030-01-02' };

function setup() {
  const database = new DatabaseSync(':memory:');
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL, phone TEXT, created_at TEXT NOT NULL);
    CREATE TABLE properties (id INTEGER PRIMARY KEY, status TEXT NOT NULL);
    CREATE TABLE rooms (id INTEGER PRIMARY KEY, property_id INTEGER NOT NULL, rent_per_bed REAL);
    CREATE TABLE beds (id INTEGER PRIMARY KEY, room_id INTEGER NOT NULL, bed_number TEXT NOT NULL, status TEXT NOT NULL);
    CREATE TABLE tenants (id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id), property_id INTEGER NOT NULL, room_id INTEGER NOT NULL, bed_id INTEGER NOT NULL,
      name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT, id_type TEXT, id_detail TEXT, emergency_name TEXT, emergency_phone TEXT, share_contact INTEGER,
      rent REAL NOT NULL, deposit REAL, joined_date TEXT NOT NULL, checkout_date TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL);
    INSERT INTO users VALUES (1, 'Staff', 'staff@example.test', 'x', 'admin', NULL, '2030-01-01');
    INSERT INTO properties VALUES (10, 'active');
    INSERT INTO rooms VALUES (1, 10, 6500), (2, 20, 6500);
    INSERT INTO beds VALUES (1, 1, 'A', 'vacant'), (2, 1, 'B', 'occupied'), (3, 2, 'A', 'vacant');
    ${INVITATION_SCHEMA_SQL}
    ${APPLICATION_SCHEMA_SQL}
  `);
  return database;
}

describe('tenant applications', () => {
  let database: ReturnType<typeof setup>;
  beforeEach(() => {
    setClock(() => new Date('2030-01-01T10:00:00.000Z'));
    database = setup();
    createInvitation(database, 10, 1, 'code-1');
    createInvitation(database, 10, 1, 'code-2');
  });
  afterEach(() => {
    setClock(null);
    database.close();
  });

  const submit = (code = 'code-1', token = 'verify-token-1') => submitApplication(database, { ...applicant, code }, token);

  it('consumes the invitation on submission and rejects reuse or unknown codes', () => {
    const { id, propertyId } = submit();
    expect(propertyId).toBe(10);
    expect(listApplications(database, 10)[0]).toMatchObject({ id, email: 'asha@example.test', status: 'pending', email_verified_at: null });
    expect(() => submit('code-1')).toThrow(ApplicationError);
    expect(() => submitApplication(database, { ...applicant, email: 'other@example.test', code: 'nope' }, 't')).toThrow(/invalid or expired/i);
    expect(JSON.stringify(listApplications(database, 10))).not.toMatch(/hash|verify-token/);
  });

  it('rolls back invitation consumption when the application cannot be stored', () => {
    database.exec("INSERT INTO users VALUES (5, 'Other', 'asha@example.test', 'x', 'tenant', NULL, '2030-01-01')");
    expect(() => submit('code-1')).toThrow(ApplicationError);
    expect(listInvitations(database, 10).every((invite) => invite.consumed_at === null)).toBe(true);
  });

  it('lets an already submitted application continue after the invitation is revoked', () => {
    const { id } = submit();
    revokeInvitation(database, 10, Number(listInvitations(database, 10).find((i) => i.consumed_at)!.id));
    expect(verifyApplicationEmail(database, id, 'verify-token-1')).toBe(true);
  });

  it('verifies email once, with a wrong or expired token failing', () => {
    const { id } = submit();
    expect(verifyApplicationEmail(database, id, 'wrong')).toBe(false);
    setClock(() => new Date('2030-01-02T10:00:01.000Z'));
    expect(verifyApplicationEmail(database, id, 'verify-token-1')).toBe(false);
    expect(reissueEmailToken(database, 'ASHA@example.test', 'verify-token-2')).toBe(id);
    expect(verifyApplicationEmail(database, id, 'verify-token-1')).toBe(false);
    expect(verifyApplicationEmail(database, id, 'verify-token-2')).toBe(true);
    expect(verifyApplicationEmail(database, id, 'verify-token-2')).toBe(false);
    expect(reissueEmailToken(database, 'asha@example.test', 'again')).toBeNull();
  });

  it('requires verified email and identity before approval, then atomically creates the account and occupies the bed', () => {
    const { id } = submit();
    const approve = () => approveApplication(database, 10, id, 1, placement);
    expect(approve).toThrow(/email/i);
    verifyApplicationEmail(database, id, 'verify-token-1');
    expect(approve).toThrow(/identity/i);
    expect(markIdentityVerified(database, 20, id, 1)).toBe(false);
    expect(markIdentityVerified(database, 10, id, 1)).toBe(true);
    const result = approve();
    expect(result.tenantId).toBeGreaterThan(0);
    expect(database.prepare("SELECT role, password_hash FROM users WHERE email = 'asha@example.test'").get()).toEqual({ role: 'tenant', password_hash: 'hash' });
    expect(database.prepare('SELECT status FROM beds WHERE id = 1').get()).toEqual({ status: 'occupied' });
    expect(() => approve()).toThrow(/already/i);
  });

  it('rejects unavailable beds and rooms of other properties without partial writes', () => {
    const { id } = submit();
    verifyApplicationEmail(database, id, 'verify-token-1');
    markIdentityVerified(database, 10, id, 1);
    expect(() => approveApplication(database, 10, id, 1, { ...placement, bedId: 2 })).toThrow(/bed/i);
    expect(() => approveApplication(database, 10, id, 1, { ...placement, roomId: 2, bedId: 3 })).toThrow(/room/i);
    expect(database.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'tenant'").get()).toEqual({ n: 0 });
    expect(listApplications(database, 10)[0].status).toBe('pending');
  });

  it('records rejection once and keeps it scoped to the property', () => {
    const { id } = submit();
    expect(() => rejectApplication(database, 20, id, 1, 'no')).toThrow(/not found/i);
    rejectApplication(database, 10, id, 1, 'Incomplete documents');
    expect(listApplications(database, 10)[0]).toMatchObject({ status: 'rejected', review_note: 'Incomplete documents' });
    expect(() => rejectApplication(database, 10, id, 1, '')).toThrow(/already/i);
  });
});
