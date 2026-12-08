import { DatabaseSync } from 'node:sqlite';
import { nowIso } from './clock.ts';
import { withImmediateTransaction } from './transactions.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export interface CreateRoomRecordInput {
  propertyId: number;
  roomNumber: string;
  floor: number;
  capacity: number;
  rentPerBed?: number;
  roomType: string;
  hasBathroom: boolean;
}

export interface DeletedRoomRecord {
  propertyId: number;
  roomNumber: string;
  capacity: number;
}

export class RoomWriteError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'RoomWriteError';
    this.statusCode = statusCode;
  }
}

export function createRoomRecord(database: SqliteDatabase, input: CreateRoomRecordInput): number {
  const roomNumber = input.roomNumber.trim();
  if (!roomNumber) throw new RoomWriteError('Room number is required');
  if (!Number.isInteger(input.capacity) || input.capacity < 1 || input.capacity > 12) {
    throw new RoomWriteError('Room capacity must be an integer between 1 and 12');
  }
  if (!Number.isInteger(input.floor) || input.floor < 0 || input.floor > 20) {
    throw new RoomWriteError('Floor must be an integer between 0 and 20');
  }
  if (
    input.rentPerBed !== undefined &&
    (!Number.isFinite(input.rentPerBed) || input.rentPerBed < 0)
  ) {
    throw new RoomWriteError('Rent per bed must be a non-negative number');
  }

  return withImmediateTransaction(database, () => {
    const configuredRate = database
      .prepare('SELECT rent_per_bed FROM property_sharing_rents WHERE property_id = ? AND capacity = ?')
      .get(input.propertyId, input.capacity) as { rent_per_bed: number } | undefined;
    const effectiveRent = input.rentPerBed ?? configuredRate?.rent_per_bed ?? 6000;
    const now = nowIso();
    let roomId: number;

    try {
      const roomResult = database
        .prepare(`
          INSERT INTO rooms (property_id, room_number, floor, capacity, rent_per_bed, room_type, has_bathroom, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          input.propertyId,
          roomNumber,
          input.floor,
          input.capacity,
          effectiveRent,
          input.roomType,
          input.hasBathroom ? 1 : 0,
          now,
        );
      roomId = Number(roomResult.lastInsertRowid);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message.includes('UNIQUE constraint failed: rooms.property_id, rooms.room_number')
      ) {
        throw new RoomWriteError('Room number already exists in this property', 409);
      }
      throw error;
    }

    database
      .prepare(`
        INSERT OR IGNORE INTO property_sharing_rents (property_id, capacity, rent_per_bed, updated_at)
        VALUES (?, ?, ?, ?)
      `)
      .run(input.propertyId, input.capacity, effectiveRent, now);

    const bedNumbers = 'ABCDEFGHIJKL';
    const bedStatement = database.prepare('INSERT INTO beds (room_id, bed_number, status) VALUES (?, ?, ?)');
    for (const bedNumber of bedNumbers.slice(0, input.capacity)) {
      bedStatement.run(roomId, bedNumber, 'vacant');
    }

    return roomId;
  });
}

export function deleteRoomRecord(
  database: SqliteDatabase,
  roomId: number,
): DeletedRoomRecord | null {
  return withImmediateTransaction(database, () => {
    const room = database
      .prepare('SELECT property_id, room_number, capacity FROM rooms WHERE id = ?')
      .get(roomId) as { property_id: number; room_number: string; capacity: number } | undefined;
    if (!room) return null;

    const activeTenants = database
      .prepare("SELECT COUNT(*) AS count FROM tenants WHERE room_id = ? AND status = 'active'")
      .get(roomId) as { count: number };
    if (activeTenants.count > 0) {
      throw new RoomWriteError(
        'Cannot delete room while active tenants are staying in it. Please relocate or check out tenants first.',
      );
    }

    const tenantHistory = database
      .prepare('SELECT COUNT(*) AS count FROM tenants WHERE room_id = ?')
      .get(roomId) as { count: number };
    if (tenantHistory.count > 0) {
      throw new RoomWriteError('Cannot delete room with tenant history; tenant records must be retained.');
    }

    const deletion = database.prepare('DELETE FROM rooms WHERE id = ?').run(roomId);
    if (Number(deletion.changes) !== 1) return null;

    const remainingRooms = database
      .prepare('SELECT COUNT(*) AS count FROM rooms WHERE property_id = ? AND capacity = ?')
      .get(room.property_id, room.capacity) as { count: number };
    if (remainingRooms.count === 0) {
      database
        .prepare('DELETE FROM property_sharing_rents WHERE property_id = ? AND capacity = ?')
        .run(room.property_id, room.capacity);
    }

    return {
      propertyId: room.property_id,
      roomNumber: room.room_number,
      capacity: room.capacity,
    };
  });
}
