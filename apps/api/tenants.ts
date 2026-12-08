import { DatabaseSync } from 'node:sqlite';
import { nowIso } from './clock.ts';
import { withImmediateTransaction } from './transactions.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export interface UpdateTenantDetailsInput {
  name: string;
  phone: string;
  email?: string;
  rent: number;
  deposit: number;
  idType: string;
  idDetail: string;
  emergencyName: string;
  emergencyPhone: string;
  shareContact: boolean;
}

export function updateTenantDetails(
  database: SqliteDatabase,
  tenantId: number,
  details: UpdateTenantDetailsInput,
): void {
  database
    .prepare(`
      UPDATE tenants
      SET name = ?, phone = ?, email = ?, rent = ?, deposit = ?,
          id_type = ?, id_detail = ?, emergency_name = ?, emergency_phone = ?, share_contact = ?
      WHERE id = ?
    `)
    .run(
      details.name,
      details.phone,
      details.email || null,
      details.rent,
      details.deposit,
      details.idType,
      details.idDetail,
      details.emergencyName,
      details.emergencyPhone,
      details.shareContact ? 1 : 0,
      tenantId,
    );
}

export interface CreateTenantRecordInput {
  propertyId: number;
  roomId: number;
  bedId: number;
  name: string;
  phone: string;
  email?: string;
  createPortalAccount?: boolean;
  passwordHash?: string;
  rent: number;
  deposit: number;
  joinedDate: string;
  idType: string;
  idDetail: string;
  emergencyName: string;
  emergencyPhone: string;
  shareContact: boolean;
}

export interface CreatedTenantRecord {
  tenantId: number;
  bedNumber: string;
  accountCreated: boolean;
}

export class TenantCreationError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'TenantCreationError';
    this.statusCode = statusCode;
  }
}

export class TenantWriteError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'TenantWriteError';
    this.statusCode = statusCode;
  }
}

export function createTenantRecord(
  database: SqliteDatabase,
  input: CreateTenantRecordInput,
): CreatedTenantRecord {
  return withImmediateTransaction(database, () => insertTenantRecord(database, input));
}

/** Must run inside a transaction opened by the caller. */
export function insertTenantRecord(
  database: SqliteDatabase,
  input: CreateTenantRecordInput,
): CreatedTenantRecord {
  {
    const room = database
      .prepare('SELECT id FROM rooms WHERE id = ? AND property_id = ?')
      .get(input.roomId, input.propertyId);
    if (!room) {
      throw new TenantCreationError('Selected room not found in this property', 404);
    }

    const bed = database
      .prepare('SELECT status, bed_number FROM beds WHERE id = ? AND room_id = ?')
      .get(input.bedId, input.roomId) as { status: string; bed_number: string } | undefined;
    if (!bed || bed.status !== 'vacant') {
      throw new TenantCreationError('Selected bed is already occupied or unavailable', 400);
    }

    let userId: number | null = null;
    let accountCreated = false;
    if (input.createPortalAccount || input.email) {
      const userEmail = (input.email || `${input.phone.replace(/\D/g, '')}@staydesk.in`).trim().toLowerCase();
      const existingUser = database
        .prepare('SELECT id, role FROM users WHERE LOWER(email) = LOWER(?)')
        .get(userEmail) as { id: number; role: string } | undefined;

      if (existingUser && existingUser.role !== 'tenant') {
        throw new TenantCreationError('That email is already assigned to a non-tenant account', 409);
      }

      if (existingUser) {
        userId = existingUser.id;
      } else {
        if (!input.passwordHash) {
          throw new Error('A password hash is required to create a tenant portal account');
        }
        const now = nowIso();
        const userResult = database
          .prepare(`
            INSERT INTO users (name, email, password_hash, role, phone, created_at)
            VALUES (?, ?, ?, 'tenant', ?, ?)
          `)
          .run(input.name, userEmail, input.passwordHash, input.phone, now);
        userId = Number(userResult.lastInsertRowid);
        accountCreated = true;
      }
    }

    const now = nowIso();
    const tenantResult = database
      .prepare(`
        INSERT INTO tenants (
          user_id, property_id, room_id, bed_id, name, phone, email,
          id_type, id_detail, emergency_name, emergency_phone, share_contact,
          rent, deposit, joined_date, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
      `)
      .run(
        userId,
        input.propertyId,
        input.roomId,
        input.bedId,
        input.name,
        input.phone,
        input.email || null,
        input.idType,
        input.idDetail,
        input.emergencyName,
        input.emergencyPhone,
        input.shareContact ? 1 : 0,
        input.rent,
        input.deposit,
        input.joinedDate,
        now,
      );

    const bedUpdate = database
      .prepare("UPDATE beds SET status = 'occupied' WHERE id = ? AND status = 'vacant'")
      .run(input.bedId);
    if (Number(bedUpdate.changes) !== 1) {
      throw new TenantCreationError('Selected bed is already occupied or unavailable', 400);
    }

    return {
      tenantId: Number(tenantResult.lastInsertRowid),
      bedNumber: bed.bed_number,
      accountCreated,
    };
  }
}

export function checkoutTenantRecord(
  database: SqliteDatabase,
  tenantId: number,
  checkoutDate: string,
): string {
  return withImmediateTransaction(database, () => {
    const tenant = database
      .prepare("SELECT name, bed_id FROM tenants WHERE id = ? AND status = 'active'")
      .get(tenantId) as { name: string; bed_id: number } | undefined;
    if (!tenant) throw new TenantWriteError('Active tenant not found', 404);

    const bedUpdate = database
      .prepare("UPDATE beds SET status = 'vacant' WHERE id = ? AND status = 'occupied'")
      .run(tenant.bed_id);
    if (Number(bedUpdate.changes) !== 1) {
      throw new TenantWriteError('Tenant bed is no longer occupied', 409);
    }

    const tenantUpdate = database
      .prepare(`
        UPDATE tenants SET status = 'checkedout', checkout_date = ?
        WHERE id = ? AND status = 'active'
      `)
      .run(checkoutDate, tenantId);
    if (Number(tenantUpdate.changes) !== 1) {
      throw new TenantWriteError('Active tenant not found', 404);
    }

    return tenant.name;
  });
}

export function restoreTenantRecord(database: SqliteDatabase, tenantId: number): string {
  return withImmediateTransaction(database, () => {
    const tenant = database
      .prepare("SELECT name, bed_id FROM tenants WHERE id = ? AND status = 'checkedout'")
      .get(tenantId) as { name: string; bed_id: number } | undefined;
    if (!tenant) throw new TenantWriteError('Checked out tenant not found', 404);

    const bedUpdate = database
      .prepare("UPDATE beds SET status = 'occupied' WHERE id = ? AND status = 'vacant'")
      .run(tenant.bed_id);
    if (Number(bedUpdate.changes) !== 1) {
      throw new TenantWriteError(
        'Original bed is no longer vacant. Restore is only possible when the original bed is vacant.',
        400,
      );
    }

    const tenantUpdate = database
      .prepare(`
        UPDATE tenants SET status = 'active', checkout_date = NULL
        WHERE id = ? AND status = 'checkedout'
      `)
      .run(tenantId);
    if (Number(tenantUpdate.changes) !== 1) {
      throw new TenantWriteError('Checked out tenant not found', 404);
    }

    return tenant.name;
  });
}
