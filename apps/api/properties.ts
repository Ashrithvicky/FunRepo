import { DatabaseSync } from 'node:sqlite';
import { assignPropertyToAdminOneToOne } from './admins.ts';
import { nowIso } from './clock.ts';
import { withImmediateTransaction } from './transactions.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export class PropertyWriteError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'PropertyWriteError';
    this.statusCode = statusCode;
  }
}

const ADMIN_NOT_FOUND = 'Selected Admin account does not exist';

export interface PropertyDetails {
  name: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  upi_id: string;
  bank_account_name: string;
  bank_account_number: string;
  bank_ifsc: string;
}

function adminExists(database: SqliteDatabase, adminId: number): boolean {
  return Boolean(database.prepare("SELECT id FROM users WHERE id = ? AND role = 'admin'").get(adminId));
}

export function createProperty(
  database: SqliteDatabase,
  property: PropertyDetails,
  adminId: number | null,
): number {
  return withImmediateTransaction(database, () => {
    if (adminId !== null) {
      if (!adminExists(database, adminId)) throw new PropertyWriteError(ADMIN_NOT_FOUND, 400);
      database.prepare('UPDATE properties SET admin_id = NULL WHERE admin_id = ?').run(adminId);
    }
    const result = database
      .prepare(`
        INSERT INTO properties (
          name, address, city, phone, email, upi_id,
          bank_account_name, bank_account_number, bank_ifsc,
          status, admin_id, created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
      `)
      .run(
        property.name,
        property.address,
        property.city,
        property.phone,
        property.email,
        property.upi_id,
        property.bank_account_name,
        property.bank_account_number,
        property.bank_ifsc,
        adminId,
        nowIso(),
      );
    return Number(result.lastInsertRowid);
  });
}

export function updateProperty(
  database: SqliteDatabase,
  propertyId: number,
  property: PropertyDetails,
  assignment?: { adminId: number | null },
): void {
  withImmediateTransaction(database, () => {
    if (assignment && assignment.adminId !== null && !adminExists(database, assignment.adminId)) {
      throw new PropertyWriteError(ADMIN_NOT_FOUND, 400);
    }
    const updated = database
      .prepare(`
        UPDATE properties
        SET name = ?, address = ?, city = ?, phone = ?, email = ?, upi_id = ?,
            bank_account_name = ?, bank_account_number = ?, bank_ifsc = ?
        WHERE id = ?
      `)
      .run(
        property.name,
        property.address,
        property.city,
        property.phone,
        property.email,
        property.upi_id,
        property.bank_account_name,
        property.bank_account_number,
        property.bank_ifsc,
        propertyId,
      );
    if (Number(updated.changes) !== 1) throw new PropertyWriteError('Property not found', 404);
    if (assignment) assignPropertyToAdminOneToOne(database, propertyId, assignment.adminId);
  });
}

export function setPropertyStatus(
  database: SqliteDatabase,
  propertyId: number,
  status: 'active' | 'archived',
): void {
  database.prepare('UPDATE properties SET status = ? WHERE id = ?').run(status, propertyId);
}

export function upsertSharingRents(
  database: SqliteDatabase,
  propertyId: number,
  rates: Array<{ capacity: number; rentPerBed: number }>,
): void {
  const now = nowIso();
  withImmediateTransaction(database, () => {
    const upsertStmt = database.prepare(`
      INSERT INTO property_sharing_rents (property_id, capacity, rent_per_bed, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(property_id, capacity)
      DO UPDATE SET rent_per_bed = excluded.rent_per_bed, updated_at = excluded.updated_at
    `);
    const updateRoomsStmt = database.prepare(
      'UPDATE rooms SET rent_per_bed = ? WHERE property_id = ? AND capacity = ?'
    );

    for (const rate of rates) {
      upsertStmt.run(propertyId, rate.capacity, rate.rentPerBed, now);
      updateRoomsStmt.run(rate.rentPerBed, propertyId, rate.capacity);
    }
  });
}
