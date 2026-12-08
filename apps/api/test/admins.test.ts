import { afterEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { assignPropertyToAdminOneToOne } from '../admins.ts';
import { withImmediateTransaction } from '../transactions.ts';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
type TestDatabase = InstanceType<typeof DatabaseSync>;

function createDatabase(): TestDatabase {
  const database = new DatabaseSync(':memory:');
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE properties (
      id INTEGER PRIMARY KEY,
      admin_id INTEGER REFERENCES users(id) ON DELETE SET NULL
    );
    INSERT INTO users VALUES (1, 'Current Admin');
    INSERT INTO properties VALUES (1, 1), (2, NULL);
  `);
  return database;
}

describe('SQLite admin property assignment', () => {
  let database: TestDatabase | undefined;

  afterEach(() => {
    database?.close();
    database = undefined;
  });

  it('moves an admin to one property and clears the previous assignment', () => {
    const db = createDatabase();
    database = db;

    withImmediateTransaction(db, () => assignPropertyToAdminOneToOne(db, 2, 1));

    expect(db.prepare('SELECT id, admin_id FROM properties ORDER BY id').all()).toEqual([
      { id: 1, admin_id: null },
      { id: 2, admin_id: 1 },
    ]);
  });

  it('rolls back both admin edits and assignments when reassignment fails', () => {
    const db = createDatabase();
    database = db;
    db.exec(`
      CREATE TRIGGER reject_second_assignment BEFORE UPDATE OF admin_id ON properties
      WHEN NEW.id = 2
      BEGIN
        SELECT RAISE(FAIL, 'assignment blocked');
      END;
    `);

    expect(() =>
      withImmediateTransaction(db, () => {
        db.prepare('UPDATE users SET name = ? WHERE id = 1').run('Changed Admin');
        assignPropertyToAdminOneToOne(db, 2, 1);
      }),
    ).toThrow('assignment blocked');

    expect(db.prepare('SELECT name FROM users WHERE id = 1').get()).toEqual({ name: 'Current Admin' });
    expect(db.prepare('SELECT id, admin_id FROM properties ORDER BY id').all()).toEqual([
      { id: 1, admin_id: 1 },
      { id: 2, admin_id: null },
    ]);
  });
});
