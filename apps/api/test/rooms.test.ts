import { afterEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { createRoomRecord, deleteRoomRecord, RoomWriteError } from '../rooms.ts';

const require = createRequire(import.meta.url);
const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
type TestDatabase = InstanceType<typeof DatabaseSync>;

function createDatabase(): TestDatabase {
  const database = new DatabaseSync(':memory:');
  database.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE rooms (
      id INTEGER PRIMARY KEY,
      property_id INTEGER NOT NULL,
      room_number TEXT NOT NULL,
      floor INTEGER NOT NULL,
      capacity INTEGER NOT NULL,
      rent_per_bed REAL NOT NULL,
      room_type TEXT NOT NULL,
      has_bathroom INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(property_id, room_number)
    );
    CREATE TABLE beds (
      id INTEGER PRIMARY KEY,
      room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      bed_number TEXT NOT NULL,
      status TEXT NOT NULL,
      UNIQUE(room_id, bed_number)
    );
    CREATE TABLE property_sharing_rents (
      id INTEGER PRIMARY KEY,
      property_id INTEGER NOT NULL,
      capacity INTEGER NOT NULL,
      rent_per_bed REAL NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(property_id, capacity)
    );
    CREATE TABLE tenants (
      id INTEGER PRIMARY KEY,
      room_id INTEGER NOT NULL REFERENCES rooms(id),
      bed_id INTEGER NOT NULL REFERENCES beds(id),
      status TEXT NOT NULL
    );
  `);
  return database;
}

describe('SQLite room write workflows', () => {
  let database: TestDatabase | undefined;

  afterEach(() => {
    database?.close();
    database = undefined;
  });

  it('creates a room, preserves the configured rate, and provisions beds atomically', () => {
    const db = createDatabase();
    database = db;
    db.prepare(`
      INSERT INTO property_sharing_rents (property_id, capacity, rent_per_bed, updated_at)
      VALUES (1, 2, 7200, '2026-01-01')
    `).run();

    const roomId = createRoomRecord(db, {
      propertyId: 1,
      roomNumber: '101',
      floor: 0,
      capacity: 2,
      roomType: 'Non-AC',
      hasBathroom: true,
    });

    expect(db.prepare('SELECT * FROM rooms WHERE id = ?').get(roomId)).toMatchObject({
      floor: 0,
      capacity: 2,
      rent_per_bed: 7200,
    });
    expect(db.prepare('SELECT bed_number, status FROM beds WHERE room_id = ? ORDER BY id').all(roomId)).toEqual([
      { bed_number: 'A', status: 'vacant' },
      { bed_number: 'B', status: 'vacant' },
    ]);
  });

  it('rolls back room and sharing-rate inserts if bed provisioning fails', () => {
    const db = createDatabase();
    database = db;
    db.exec(`
      CREATE TRIGGER reject_second_bed BEFORE INSERT ON beds
      WHEN NEW.bed_number = 'B'
      BEGIN
        SELECT RAISE(FAIL, 'bed provisioning failed');
      END;
    `);

    expect(() =>
      createRoomRecord(db, {
        propertyId: 1,
        roomNumber: '101',
        floor: 1,
        capacity: 2,
        roomType: 'Non-AC',
        hasBathroom: true,
        rentPerBed: 6000,
      }),
    ).toThrow('bed provisioning failed');
    expect(db.prepare('SELECT COUNT(*) AS count FROM rooms').get()).toMatchObject({ count: 0 });
    expect(db.prepare('SELECT COUNT(*) AS count FROM beds').get()).toMatchObject({ count: 0 });
    expect(db.prepare('SELECT COUNT(*) AS count FROM property_sharing_rents').get()).toMatchObject({ count: 0 });
  });

  it('rejects invalid room capacity before writing', () => {
    const db = createDatabase();
    database = db;

    expect(() =>
      createRoomRecord(db, {
        propertyId: 1,
        roomNumber: '101',
        floor: 1,
        capacity: 13,
        roomType: 'Non-AC',
        hasBathroom: true,
        rentPerBed: 6000,
      }),
    ).toThrow(RoomWriteError);
    expect(db.prepare('SELECT COUNT(*) AS count FROM rooms').get()).toMatchObject({ count: 0 });
  });

  it('prevents deleting occupied or historically referenced rooms', () => {
    const db = createDatabase();
    database = db;
    db.exec(`
      INSERT INTO rooms VALUES (1, 1, '101', 1, 2, 6000, 'Non-AC', 1, '2026-01-01');
      INSERT INTO beds VALUES (1, 1, 'A', 'occupied');
      INSERT INTO tenants VALUES (1, 1, 1, 'active');
    `);

    expect(() => deleteRoomRecord(db, 1)).toThrow('Cannot delete room while active tenants are staying in it');
    db.prepare("UPDATE tenants SET status = 'checkedout' WHERE id = 1").run();
    expect(() => deleteRoomRecord(db, 1)).toThrow('Cannot delete room with tenant history');
    expect(db.prepare('SELECT COUNT(*) AS count FROM rooms WHERE id = 1').get()).toMatchObject({ count: 1 });
  });

  it('deletes an unreferenced room and its unused sharing rate atomically', () => {
    const db = createDatabase();
    database = db;
    db.exec(`
      INSERT INTO rooms VALUES (1, 1, '101', 1, 2, 6000, 'Non-AC', 1, '2026-01-01');
      INSERT INTO beds VALUES (1, 1, 'A', 'vacant');
      INSERT INTO property_sharing_rents VALUES (1, 1, 2, 6000, '2026-01-01');
    `);

    expect(deleteRoomRecord(db, 1)).toEqual({ propertyId: 1, roomNumber: '101', capacity: 2 });
    expect(db.prepare('SELECT COUNT(*) AS count FROM rooms').get()).toMatchObject({ count: 0 });
    expect(db.prepare('SELECT COUNT(*) AS count FROM beds').get()).toMatchObject({ count: 0 });
    expect(db.prepare('SELECT COUNT(*) AS count FROM property_sharing_rents').get()).toMatchObject({ count: 0 });
  });
});
