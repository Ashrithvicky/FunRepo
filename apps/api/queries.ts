import { DatabaseSync } from 'node:sqlite';
import { subtractRupees } from './money.ts';
import { escapeLike, type PageRequest } from './http/pagination.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;
type SqliteRow = Record<string, unknown>;
type UserRole = 'superadmin' | 'admin' | 'tenant';

// Keyset filter for paginated lists: id order, or (updated_at, id) order in updated_since mode.
function keysetClause(
  page: PageRequest,
  idColumn: string,
  updatedColumn: string,
): { sql: string; params: Array<number | string>; orderBy: string } {
  if (page.updatedSince !== undefined) {
    const sql: string[] = [`AND ${updatedColumn} > ?`];
    const params: Array<number | string> = [page.updatedSince];
    if (page.after) {
      sql.push(`AND (${updatedColumn} > ? OR (${updatedColumn} = ? AND ${idColumn} > ?))`);
      params.push(page.after[0], page.after[0], page.after[1]);
    }
    return { sql: sql.join(' '), params, orderBy: `ORDER BY ${updatedColumn} ASC, ${idColumn} ASC` };
  }
  return {
    sql: page.after ? `AND ${idColumn} > ?` : '',
    params: page.after ? [page.after[0]] : [],
    orderBy: `ORDER BY ${idColumn} ASC`,
  };
}

export interface PropertyRoom {
  id: number;
  public_id?: string;
  property_id: number;
  room_number: string;
  floor: number | null;
  capacity: number;
  rent_per_bed: number | null;
  room_type: string | null;
  has_bathroom: number | null;
  created_at: string;
  occupied: number;
  vacant: number;
  beds: PropertyBed[];
}

export interface PropertyBed {
  id: number;
  room_id: number;
  bed_number: string;
  status: 'vacant' | 'occupied' | 'maintenance';
  tenant_id: number | null;
  tenant_name: string | null;
  tenant_phone: string | null;
  tenant_status: string | null;
}

export interface PropertyReminder {
  id: number;
  name: string;
  phone: string;
  rent: number;
  room_number: string;
  bed_number: string;
  property_name: string;
  paid_amount: number;
  balance: number;
  isFullyPaid: boolean;
}

export interface PropertyPayment {
  id: number;
  public_id?: string;
  updated_at?: string | null;
  property_id: number;
  tenant_id: number;
  period: string;
  amount: number;
  date: string;
  method: string;
  ref: string;
  receipt_no: string;
  status: string | null;
  created_at: string;
  tenant_name: string;
  tenant_phone: string;
  room_number: string;
  bed_number: string;
}

export interface PropertyExpense {
  id: number;
  public_id?: string;
  updated_at?: string | null;
  property_id: number;
  category: string;
  amount: number;
  date: string;
  note: string;
  created_at: string;
}

export interface BedAvailability {
  room_id: number;
  room_number: string;
  bed_id: number;
  bed_number: string;
  status: PropertyBed['status'];
  isAvailable: boolean;
}

export interface TenantLedgerEntry {
  period: string;
  rentDue: number;
  paid: number;
  balance: number;
}

export interface TenantRoommate {
  id: number;
  name: string;
  phone: string | null;
  bed_number: string;
}

export type TenantReadRow = Record<string, unknown>;

export interface PropertyComplaint {
  id: number;
  public_id?: string;
  property_id: number;
  tenant_id: number;
  title: string;
  description: string;
  category: string | null;
  priority: string | null;
  status: string | null;
  resolution_note: string | null;
  created_at: string;
  updated_at: string | null;
  tenant_name: string;
  tenant_phone: string;
  room_number: string;
}

export interface PropertyFinancialSummary {
  period: string;
  expectedRent: number;
  collectedRent: number;
  outstandingRent: number;
  totalExpenses: number;
  netCashFlow: number;
  totalDeposits: number;
  totalBeds: number;
  occupiedBeds: number;
  vacantBeds: number;
  occupancyRate: number;
  expenseBreakdown: Array<{ category: string; cat_total: number }>;
}

export interface PropertyTenantListRow extends SqliteRow {
  id: number;
  name: string;
  phone: string;
  email: string | null;
  id_detail: string | null;
  room_number: string;
  bed_number: string;
  current_month_paid: number;
}

export interface SuperadminAdminRow {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  is_active: number;
  permissions: string | null;
  created_at: string;
  assigned_property_id: number | null;
  assigned_property_name: string | null;
  assigned_property_status: string | null;
}

export interface AdminSignupRequestRow {
  id: number;
  name: string;
  email: string;
  phone: string;
  requested_property_id: string | null;
  status: string;
  reviewer_note: string | null;
  assigned_property_id: number | null;
  created_at: string;
  reviewed_at: string | null;
  assigned_property_name: string | null;
}

export interface SignInUserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  phone: string | null;
  is_active: number;
  token_version: number | null;
  permissions: string | null;
}

export interface AuthUserRow {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  phone: string | null;
  is_active: number;
  permissions: string | null;
}

export interface PaymentReceipt extends PropertyPayment {
  monthly_rent: number;
  property_name: string;
  property_address: string | null;
  property_city: string | null;
}

export interface BackupExportData {
  properties: SqliteRow[];
  rooms: SqliteRow[];
  beds: SqliteRow[];
  tenants: SqliteRow[];
  payments: SqliteRow[];
  expenses: SqliteRow[];
}

interface RoomBedRow {
  id: number;
  public_id?: string;
  property_id: number;
  room_number: string;
  floor: number | null;
  capacity: number;
  rent_per_bed: number | null;
  room_type: string | null;
  has_bathroom: number | null;
  created_at: string;
  bed_id: number | null;
  bed_room_id: number | null;
  bed_number: string | null;
  bed_status: PropertyBed['status'] | null;
  tenant_id: number | null;
  tenant_name: string | null;
  tenant_phone: string | null;
  tenant_status: string | null;
}

interface ReminderRow {
  id: number;
  name: string;
  phone: string;
  rent: number;
  room_number: string;
  bed_number: string;
  property_name: string;
  paid_amount: number;
}

// Columns added by migrations (public_id, updated_at) are exposed only when the row carries them.
function optionalFields(row: SqliteRow, fields: string[]): SqliteRow {
  const extra: SqliteRow = {};
  for (const field of fields) {
    const value = row[field];
    if (typeof value === 'string' || value === null) extra[field] = value;
  }
  return extra;
}

function numberField(row: SqliteRow, field: string): number {
  const value = row[field];
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  throw new Error(`Expected numeric database value for ${field}`);
}

function nullableNumberField(row: SqliteRow, field: string): number | null {
  const value = row[field];
  if (value === null) return null;
  return numberField(row, field);
}

function stringField(row: SqliteRow, field: string): string {
  const value = row[field];
  if (typeof value !== 'string') throw new Error(`Expected text database value for ${field}`);
  return value;
}

function userRoleField(row: SqliteRow): UserRole {
  const role = stringField(row, 'role');
  if (role === 'superadmin' || role === 'admin' || role === 'tenant') return role;
  throw new Error(`Unexpected user role in database: ${role}`);
}

function nullableStringField(row: SqliteRow, field: string): string | null {
  const value = row[field];
  if (value === null) return null;
  return stringField(row, field);
}

function periodIndex(period: string): number {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) throw new Error('Billing period must use YYYY-MM format');
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) throw new Error('Billing period must be a valid calendar month');
  return year * 12 + month - 1;
}

function validateDate(value: string, field: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${field} must use a valid YYYY-MM-DD date`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error(`${field} must use a valid YYYY-MM-DD date`);
  }
}

export function getSignInUserByEmail(database: SqliteDatabase, email: string): SignInUserRow | undefined {
  const row = database
    .prepare(`
      SELECT id, name, email, password_hash, role, phone, is_active, token_version, permissions
      FROM users
      WHERE LOWER(email) = LOWER(?)
    `)
    .get(email) as SqliteRow | undefined;
  if (!row) return undefined;
  return {
    id: numberField(row, 'id'),
    name: stringField(row, 'name'),
    email: stringField(row, 'email'),
    password_hash: stringField(row, 'password_hash'),
    role: userRoleField(row),
    phone: nullableStringField(row, 'phone'),
    is_active: numberField(row, 'is_active'),
    token_version: nullableNumberField(row, 'token_version'),
    permissions: nullableStringField(row, 'permissions'),
  };
}

export function getAuthUser(database: SqliteDatabase, userId: number): AuthUserRow | undefined {
  const row = database
    .prepare('SELECT id, name, email, role, phone, is_active, permissions FROM users WHERE id = ?')
    .get(userId) as SqliteRow | undefined;
  if (!row) return undefined;
  return {
    id: numberField(row, 'id'),
    name: stringField(row, 'name'),
    email: stringField(row, 'email'),
    role: userRoleField(row),
    phone: nullableStringField(row, 'phone'),
    is_active: numberField(row, 'is_active'),
    permissions: nullableStringField(row, 'permissions'),
  };
}

export function getTenantIdentityForUser(
  database: SqliteDatabase,
  userId: number,
): { id: number; property_id: number } | undefined {
  const row = database
    .prepare("SELECT id, property_id FROM tenants WHERE user_id = ? AND status = 'active' ORDER BY id DESC")
    .get(userId) as SqliteRow | undefined;
  if (!row) return undefined;
  return {
    id: numberField(row, 'id'),
    property_id: numberField(row, 'property_id'),
  };
}

export function getAdminPropertyIds(database: SqliteDatabase, adminId: number): number[] {
  return database
    .prepare('SELECT id FROM properties WHERE admin_id = ? ORDER BY id ASC')
    .all(adminId)
    .map((row) => numberField(row, 'id'));
}

export function getAllPropertyIds(database: SqliteDatabase): number[] {
  return database
    .prepare('SELECT id FROM properties ORDER BY id ASC')
    .all()
    .map((row) => numberField(row, 'id'));
}

export function hasProperty(database: SqliteDatabase, propertyId: number): boolean {
  return Boolean(database.prepare('SELECT id FROM properties WHERE id = ?').get(propertyId));
}

export function getTenantDetailsForAuthUser(database: SqliteDatabase, userId: number): SqliteRow | undefined {
  return database
    .prepare(`
      SELECT t.*, r.room_number, b.bed_number, p.name as property_name, p.address as property_address
      FROM tenants t
      JOIN rooms r ON t.room_id = r.id
      JOIN beds b ON t.bed_id = b.id
      JOIN properties p ON t.property_id = p.id
      WHERE t.user_id = ? AND t.status = 'active'
      ORDER BY t.id DESC
    `)
    .get(userId);
}

export function getPaymentReceipt(database: SqliteDatabase, paymentId: number): PaymentReceipt | undefined {
  const row = database
    .prepare(`
      SELECT p.*, t.name as tenant_name, t.phone as tenant_phone, t.rent as monthly_rent,
        r.room_number, b.bed_number, pr.name as property_name, pr.address as property_address,
        pr.city as property_city
      FROM payments p
      JOIN tenants t ON p.tenant_id = t.id
      JOIN rooms r ON t.room_id = r.id
      JOIN beds b ON t.bed_id = b.id
      JOIN properties pr ON p.property_id = pr.id
      WHERE p.id = ?
    `)
    .get(paymentId) as SqliteRow | undefined;
  if (!row) return undefined;
  return {
    id: numberField(row, 'id'),
    property_id: numberField(row, 'property_id'),
    tenant_id: numberField(row, 'tenant_id'),
    period: stringField(row, 'period'),
    amount: numberField(row, 'amount'),
    date: stringField(row, 'date'),
    method: stringField(row, 'method'),
    ref: stringField(row, 'ref'),
    receipt_no: stringField(row, 'receipt_no'),
    status: nullableStringField(row, 'status'),
    created_at: stringField(row, 'created_at'),
    tenant_name: stringField(row, 'tenant_name'),
    tenant_phone: stringField(row, 'tenant_phone'),
    room_number: stringField(row, 'room_number'),
    bed_number: stringField(row, 'bed_number'),
    monthly_rent: numberField(row, 'monthly_rent'),
    property_name: stringField(row, 'property_name'),
    property_address: nullableStringField(row, 'property_address'),
    property_city: nullableStringField(row, 'property_city'),
  };
}

export function getPropertyNotices(database: SqliteDatabase, propertyId: number): SqliteRow[] {
  return database
    .prepare('SELECT * FROM notices WHERE property_id = ? ORDER BY created_at DESC')
    .all(propertyId);
}

export function getBackupExportData(
  database: SqliteDatabase,
  propertyIds?: number[],
): BackupExportData {
  const filter = (column: string) => {
    if (propertyIds === undefined) return '';
    const placeholders = propertyIds.length > 0 ? propertyIds.map(() => '?').join(',') : 'NULL';
    return `WHERE ${column} IN (${placeholders})`;
  };
  const params = propertyIds ?? [];

  return {
    properties: database
      .prepare(`SELECT * FROM properties ${filter('id')} ORDER BY id ASC`)
      .all(...params),
    rooms: database
      .prepare(`
        SELECT r.*, pr.name as property_name
        FROM rooms r
        JOIN properties pr ON r.property_id = pr.id
        ${filter('r.property_id')}
        ORDER BY r.property_id ASC, r.room_number ASC
      `)
      .all(...params),
    beds: database
      .prepare(`
        SELECT b.*, r.room_number, pr.name as property_name
        FROM beds b
        JOIN rooms r ON b.room_id = r.id
        JOIN properties pr ON r.property_id = pr.id
        ${filter('r.property_id')}
        ORDER BY r.property_id ASC, r.room_number ASC, b.bed_number ASC
      `)
      .all(...params),
    tenants: database
      .prepare(`
        SELECT t.*, r.room_number, b.bed_number, pr.name as property_name
        FROM tenants t
        JOIN rooms r ON t.room_id = r.id
        JOIN beds b ON t.bed_id = b.id
        JOIN properties pr ON t.property_id = pr.id
        ${filter('t.property_id')}
        ORDER BY t.property_id ASC, t.status ASC, t.name ASC
      `)
      .all(...params),
    payments: database
      .prepare(`
        SELECT p.*, t.name as tenant_name, pr.name as property_name
        FROM payments p
        JOIN tenants t ON p.tenant_id = t.id
        JOIN properties pr ON p.property_id = pr.id
        ${filter('p.property_id')}
        ORDER BY p.date DESC, p.id DESC
      `)
      .all(...params),
    expenses: database
      .prepare(`
        SELECT e.*, pr.name as property_name
        FROM expenses e
        JOIN properties pr ON e.property_id = pr.id
        ${filter('e.property_id')}
        ORDER BY e.date DESC, e.id DESC
      `)
      .all(...params),
  };
}

export function getSuperadminProperties(database: SqliteDatabase): SqliteRow[] {
  return database
    .prepare(`
      SELECT p.*, u.name as admin_name, u.email as admin_email, u.is_active as admin_active,
        (SELECT COUNT(*) FROM rooms r WHERE r.property_id = p.id) as room_count,
        (SELECT COUNT(*) FROM tenants t WHERE t.property_id = p.id AND t.status = 'active') as active_tenants
      FROM properties p
      LEFT JOIN users u ON p.admin_id = u.id
      ORDER BY CASE WHEN p.status = 'active' THEN 0 ELSE 1 END, p.id ASC
    `)
    .all();
}

export function getAdminProperties(database: SqliteDatabase, adminId: number): SqliteRow[] {
  return database
    .prepare(`
      SELECT p.*,
        (SELECT COUNT(*) FROM rooms r WHERE r.property_id = p.id) as room_count,
        (SELECT COUNT(*) FROM tenants t WHERE t.property_id = p.id AND t.status = 'active') as active_tenants
      FROM properties p
      WHERE p.admin_id = ?
      ORDER BY p.id ASC
    `)
    .all(adminId);
}

export function getTenantProperties(database: SqliteDatabase, userId: number): SqliteRow[] {
  const tenant = database
    .prepare("SELECT property_id FROM tenants WHERE user_id = ? AND status = 'active' ORDER BY id DESC")
    .get(userId) as { property_id: number } | undefined;
  if (!tenant) return [];
  return database.prepare('SELECT * FROM properties WHERE id = ?').all(tenant.property_id);
}

export function getPropertySharingRents(
  database: SqliteDatabase,
  propertyId: number,
): Array<{ capacity: number; rent_per_bed: number; room_count: number }> {
  const roomGroups = database
    .prepare(`
      SELECT capacity, COUNT(*) as room_count, MIN(rent_per_bed) as current_rent
      FROM rooms
      WHERE property_id = ?
      GROUP BY capacity
      ORDER BY capacity ASC
    `)
    .all(propertyId)
    .map((row): { capacity: number; room_count: number; current_rent: number } => {
      const data: SqliteRow = row;
      return {
        capacity: numberField(data, 'capacity'),
        room_count: numberField(data, 'room_count'),
        current_rent: nullableNumberField(data, 'current_rent') ?? 0,
      };
    });

  const savedRows = database
    .prepare(`
      SELECT capacity, rent_per_bed
      FROM property_sharing_rents
      WHERE property_id = ?
      ORDER BY capacity ASC
    `)
    .all(propertyId)
    .map((row): { capacity: number; rent_per_bed: number } => {
      const data: SqliteRow = row;
      return {
        capacity: numberField(data, 'capacity'),
        rent_per_bed: numberField(data, 'rent_per_bed'),
      };
    });

  const merged = new Map<number, { capacity: number; rent_per_bed: number; room_count: number }>();
  for (const roomGroup of roomGroups) {
    merged.set(roomGroup.capacity, {
      capacity: roomGroup.capacity,
      rent_per_bed: roomGroup.current_rent,
      room_count: roomGroup.room_count,
    });
  }
  for (const savedRow of savedRows) {
    const existing = merged.get(savedRow.capacity);
    merged.set(savedRow.capacity, {
      capacity: savedRow.capacity,
      rent_per_bed: savedRow.rent_per_bed,
      room_count: existing?.room_count ?? 0,
    });
  }
  return Array.from(merged.values()).sort((left, right) => left.capacity - right.capacity);
}

export function getPropertyTenants(
  database: SqliteDatabase,
  propertyId: number,
  status: 'active' | 'checkedout' | undefined,
  currentPeriod: string,
  page?: PageRequest & { search?: string },
): PropertyTenantListRow[] {
  const filters: string[] = [];
  const filterParams: Array<number | string> = [];
  if (status) {
    filters.push('AND t.status = ?');
    filterParams.push(status);
  }
  let orderBy = 'ORDER BY t.status ASC, r.room_number ASC, b.bed_number ASC';
  let limitClause = '';
  const limitParams: number[] = [];
  if (page) {
    if (page.search) {
      const pattern = `%${escapeLike(page.search)}%`;
      filters.push(
        `AND (t.name LIKE ? ESCAPE '\\' OR t.phone LIKE ? ESCAPE '\\' OR r.room_number LIKE ? ESCAPE '\\'
              OR t.email LIKE ? ESCAPE '\\' OR t.id_detail LIKE ? ESCAPE '\\')`,
      );
      filterParams.push(pattern, pattern, pattern, pattern, pattern);
    }
    const keyset = keysetClause(page, 't.id', 't.updated_at');
    filters.push(keyset.sql);
    filterParams.push(...keyset.params);
    orderBy = keyset.orderBy;
    limitClause = 'LIMIT ?';
    limitParams.push(page.limit + 1);
  }
  return database
    .prepare(`
      SELECT t.*, r.room_number, b.bed_number,
        (SELECT COALESCE(SUM(p.amount), 0) FROM payments p
         WHERE p.tenant_id = t.id AND p.period = ? AND COALESCE(p.status, 'paid') = 'paid') as current_month_paid
      FROM tenants t
      JOIN rooms r ON t.room_id = r.id
      JOIN beds b ON t.bed_id = b.id
      WHERE t.property_id = ? ${filters.join(' ')}
      ${orderBy} ${limitClause}
    `)
    .all(currentPeriod, propertyId, ...filterParams, ...limitParams)
    .map((row): PropertyTenantListRow => {
      const data: SqliteRow = row;
      return {
        ...data,
        id: numberField(data, 'id'),
        name: stringField(data, 'name'),
        phone: stringField(data, 'phone'),
        email: nullableStringField(data, 'email'),
        id_detail: nullableStringField(data, 'id_detail'),
        room_number: stringField(data, 'room_number'),
        bed_number: stringField(data, 'bed_number'),
        current_month_paid: numberField(data, 'current_month_paid'),
      };
    });
}

export function getSuperadminAdmins(database: SqliteDatabase): SuperadminAdminRow[] {
  return database
    .prepare(`
      SELECT u.id, u.name, u.email, u.phone, u.is_active, u.permissions, u.created_at,
        p.id as assigned_property_id, p.name as assigned_property_name, p.status as assigned_property_status
      FROM users u
      LEFT JOIN properties p ON p.admin_id = u.id
      WHERE u.role = 'admin'
      ORDER BY u.id ASC
    `)
    .all()
    .map((row): SuperadminAdminRow => {
      const data: SqliteRow = row;
      return {
        id: numberField(data, 'id'),
        name: stringField(data, 'name'),
        email: stringField(data, 'email'),
        phone: nullableStringField(data, 'phone'),
        is_active: numberField(data, 'is_active'),
        permissions: nullableStringField(data, 'permissions'),
        created_at: stringField(data, 'created_at'),
        assigned_property_id: nullableNumberField(data, 'assigned_property_id'),
        assigned_property_name: nullableStringField(data, 'assigned_property_name'),
        assigned_property_status: nullableStringField(data, 'assigned_property_status'),
      };
    });
}

export function getSuperadminAdminSignupRequests(database: SqliteDatabase): AdminSignupRequestRow[] {
  return database
    .prepare(`
      SELECT r.id, r.name, r.email, r.phone, r.requested_property_id, r.status, r.reviewer_note,
        r.assigned_property_id, r.created_at, r.reviewed_at,
        p.name as assigned_property_name
      FROM admin_signup_requests r
      LEFT JOIN properties p ON r.assigned_property_id = p.id
      ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.created_at DESC, r.id DESC
    `)
    .all()
    .map((row): AdminSignupRequestRow => {
      const data: SqliteRow = row;
      return {
        id: numberField(data, 'id'),
        name: stringField(data, 'name'),
        email: stringField(data, 'email'),
        phone: stringField(data, 'phone'),
        requested_property_id: nullableStringField(data, 'requested_property_id'),
        status: stringField(data, 'status'),
        reviewer_note: nullableStringField(data, 'reviewer_note'),
        assigned_property_id: nullableNumberField(data, 'assigned_property_id'),
        created_at: stringField(data, 'created_at'),
        reviewed_at: nullableStringField(data, 'reviewed_at'),
        assigned_property_name: nullableStringField(data, 'assigned_property_name'),
      };
    });
}

export function getPropertyRooms(database: SqliteDatabase, propertyId: number): PropertyRoom[] {
  const rows = database
    .prepare(
      `SELECT
         r.*,
         b.id AS bed_id, b.room_id AS bed_room_id, b.bed_number, b.status AS bed_status,
         t.id AS tenant_id, t.name AS tenant_name, t.phone AS tenant_phone,
         t.status AS tenant_status
       FROM rooms r
       LEFT JOIN beds b ON b.room_id = r.id
       LEFT JOIN tenants t ON t.bed_id = b.id AND t.status = 'active'
       WHERE r.property_id = ?
       ORDER BY r.floor ASC, r.room_number ASC, b.bed_number ASC`
    )
    .all(propertyId)
    .map((row): RoomBedRow => {
      const data: SqliteRow = row;
      const bedStatus = nullableStringField(data, 'bed_status');
      if (
        bedStatus !== null &&
        bedStatus !== 'vacant' &&
        bedStatus !== 'occupied' &&
        bedStatus !== 'maintenance'
      ) {
        throw new Error(`Unexpected bed status: ${bedStatus}`);
      }
      return {
        ...optionalFields(data, ['public_id']),
        id: numberField(data, 'id'),
        property_id: numberField(data, 'property_id'),
        room_number: stringField(data, 'room_number'),
        floor: nullableNumberField(data, 'floor'),
        capacity: numberField(data, 'capacity'),
        rent_per_bed: nullableNumberField(data, 'rent_per_bed'),
        room_type: nullableStringField(data, 'room_type'),
        has_bathroom: nullableNumberField(data, 'has_bathroom'),
        created_at: stringField(data, 'created_at'),
        bed_id: nullableNumberField(data, 'bed_id'),
        bed_room_id: nullableNumberField(data, 'bed_room_id'),
        bed_number: nullableStringField(data, 'bed_number'),
        bed_status: bedStatus,
        tenant_id: nullableNumberField(data, 'tenant_id'),
        tenant_name: nullableStringField(data, 'tenant_name'),
        tenant_phone: nullableStringField(data, 'tenant_phone'),
        tenant_status: nullableStringField(data, 'tenant_status'),
      };
    });

  const rooms = new Map<number, PropertyRoom>();
  for (const row of rows) {
    let room = rooms.get(row.id);
    if (!room) {
      room = {
        ...(row.public_id !== undefined ? { public_id: row.public_id } : {}),
        id: row.id,
        property_id: row.property_id,
        room_number: row.room_number,
        floor: row.floor,
        capacity: row.capacity,
        rent_per_bed: row.rent_per_bed,
        room_type: row.room_type,
        has_bathroom: row.has_bathroom,
        created_at: row.created_at,
        occupied: 0,
        vacant: 0,
        beds: [],
      };
      rooms.set(row.id, room);
    }

    if (row.bed_id === null || row.bed_room_id === null || row.bed_number === null || row.bed_status === null) {
      continue;
    }

    if (row.bed_status === 'occupied') room.occupied += 1;
    room.beds.push({
      id: row.bed_id,
      room_id: row.bed_room_id,
      bed_number: row.bed_number,
      status: row.bed_status,
      tenant_id: row.tenant_id,
      tenant_name: row.tenant_name,
      tenant_phone: row.tenant_phone,
      tenant_status: row.tenant_status,
    });
  }

  for (const room of rooms.values()) {
    room.vacant = room.capacity - room.occupied;
  }
  return Array.from(rooms.values());
}

export function getPropertyReminders(
  database: SqliteDatabase,
  propertyId: number,
  period: string,
): PropertyReminder[] {
  const rows = database
    .prepare(
      `SELECT t.id, t.name, t.phone, t.rent, r.room_number, b.bed_number,
              p.name AS property_name, COALESCE(paid.paid_amount, 0) AS paid_amount
       FROM tenants t
       JOIN rooms r ON r.id = t.room_id
       JOIN beds b ON b.id = t.bed_id
       JOIN properties p ON p.id = t.property_id
       LEFT JOIN (
         SELECT tenant_id, SUM(amount) AS paid_amount
         FROM payments
         WHERE property_id = ? AND period = ? AND COALESCE(status, 'paid') = 'paid'
         GROUP BY tenant_id
       ) paid ON paid.tenant_id = t.id
       WHERE t.property_id = ? AND t.status = 'active'
       ORDER BY r.room_number ASC, b.bed_number ASC, t.id ASC`
    )
    .all(propertyId, period, propertyId)
    .map((row): ReminderRow => {
      const data: SqliteRow = row;
      return {
        id: numberField(data, 'id'),
        name: stringField(data, 'name'),
        phone: stringField(data, 'phone'),
        rent: numberField(data, 'rent'),
        room_number: stringField(data, 'room_number'),
        bed_number: stringField(data, 'bed_number'),
        property_name: stringField(data, 'property_name'),
        paid_amount: numberField(data, 'paid_amount'),
      };
    });

  return rows.map((row) => {
    const balance = Math.max(0, subtractRupees(row.rent, row.paid_amount));
    return {
      ...row,
      balance,
      isFullyPaid: balance === 0,
    };
  });
}

export function getPropertyPayments(
  database: SqliteDatabase,
  propertyId: number,
  period?: string,
  page?: PageRequest,
): PropertyPayment[] {
  const filters: string[] = [];
  const params: Array<number | string> = [propertyId];
  if (period) {
    filters.push('AND p.period = ?');
    params.push(period);
  }
  let orderBy = 'ORDER BY p.date DESC, p.id DESC';
  let limitClause = '';
  if (page) {
    const keyset = keysetClause(page, 'p.id', 'p.updated_at');
    filters.push(keyset.sql);
    params.push(...keyset.params, page.limit + 1);
    orderBy = keyset.orderBy;
    limitClause = 'LIMIT ?';
  }
  const rows = database
    .prepare(
      `SELECT p.*, t.name AS tenant_name, t.phone AS tenant_phone, r.room_number, b.bed_number
       FROM payments p
       JOIN tenants t ON p.tenant_id = t.id
       JOIN rooms r ON t.room_id = r.id
       JOIN beds b ON t.bed_id = b.id
       WHERE p.property_id = ? ${filters.join(' ')}
       ${orderBy} ${limitClause}`
    )
    .all(...params);

  return rows.map((row): PropertyPayment => {
    const data: SqliteRow = row;
    return {
      ...optionalFields(data, ['public_id', 'updated_at']),
      id: numberField(data, 'id'),
      property_id: numberField(data, 'property_id'),
      tenant_id: numberField(data, 'tenant_id'),
      period: stringField(data, 'period'),
      amount: numberField(data, 'amount'),
      date: stringField(data, 'date'),
      method: stringField(data, 'method'),
      ref: stringField(data, 'ref'),
      receipt_no: stringField(data, 'receipt_no'),
      status: nullableStringField(data, 'status'),
      created_at: stringField(data, 'created_at'),
      tenant_name: stringField(data, 'tenant_name'),
      tenant_phone: stringField(data, 'tenant_phone'),
      room_number: stringField(data, 'room_number'),
      bed_number: stringField(data, 'bed_number'),
    };
  });
}

export function getPropertyExpenses(
  database: SqliteDatabase,
  propertyId: number,
  period?: string,
  page?: PageRequest,
): PropertyExpense[] {
  const filters: string[] = [];
  const params: Array<number | string> = [propertyId];
  if (period) {
    filters.push("AND strftime('%Y-%m', date) = ?");
    params.push(period);
  }
  let orderBy = 'ORDER BY date DESC, id DESC';
  let limitClause = '';
  if (page) {
    const keyset = keysetClause(page, 'id', 'updated_at');
    filters.push(keyset.sql);
    params.push(...keyset.params, page.limit + 1);
    orderBy = keyset.orderBy;
    limitClause = 'LIMIT ?';
  }
  return database
    .prepare(
      `SELECT *
       FROM expenses
       WHERE property_id = ? ${filters.join(' ')}
       ${orderBy} ${limitClause}`
    )
    .all(...params)
    .map((row): PropertyExpense => {
      const data: SqliteRow = row;
      return {
        ...optionalFields(data, ['public_id', 'updated_at']),
        id: numberField(data, 'id'),
        property_id: numberField(data, 'property_id'),
        category: stringField(data, 'category'),
        amount: numberField(data, 'amount'),
        date: stringField(data, 'date'),
        note: stringField(data, 'note'),
        created_at: stringField(data, 'created_at'),
      };
    });
}

export function getPropertyBedAvailability(
  database: SqliteDatabase,
  propertyId: number,
  startDate: string,
  endDate: string,
): BedAvailability[] {
  validateDate(startDate, 'startDate');
  validateDate(endDate, 'endDate');
  if (endDate < startDate) throw new Error('endDate must be on or after startDate');

  return database
    .prepare(
      `SELECT r.id AS room_id, r.room_number, b.id AS bed_id, b.bed_number, b.status,
              CASE WHEN b.status = 'vacant' AND NOT EXISTS (
                SELECT 1
                FROM tenants t
                WHERE t.bed_id = b.id
                  AND date(t.joined_date) <= date(?)
                  AND date(COALESCE(t.checkout_date, '9999-12-31')) >= date(?)
              ) THEN 1 ELSE 0 END AS is_available
       FROM rooms r
       JOIN beds b ON b.room_id = r.id
       WHERE r.property_id = ?
       ORDER BY r.floor ASC, r.room_number ASC, b.bed_number ASC`
    )
    .all(endDate, startDate, propertyId)
    .map((row): BedAvailability => {
      const data: SqliteRow = row;
      const status = stringField(data, 'status');
      if (status !== 'vacant' && status !== 'occupied' && status !== 'maintenance') {
        throw new Error(`Unexpected bed status: ${status}`);
      }
      return {
        room_id: numberField(data, 'room_id'),
        room_number: stringField(data, 'room_number'),
        bed_id: numberField(data, 'bed_id'),
        bed_number: stringField(data, 'bed_number'),
        status,
        isAvailable: numberField(data, 'is_available') === 1,
      };
    });
}

export function getTenantLedger(
  database: SqliteDatabase,
  tenantId: number,
  fromPeriod: string,
  toPeriod: string,
): TenantLedgerEntry[] {
  const start = periodIndex(fromPeriod);
  const end = periodIndex(toPeriod);
  if (end < start) throw new Error('toPeriod must be the same as or later than fromPeriod');
  if (end - start > 240) throw new Error('Ledger period range cannot exceed 20 years');

  return database
    .prepare(
      `WITH RECURSIVE periods(period) AS (
         SELECT ?
         UNION ALL
         SELECT strftime('%Y-%m', date(period || '-01', '+1 month'))
         FROM periods
         WHERE period < ?
       )
       SELECT periods.period, t.rent AS rent_due,
              COALESCE(SUM(p.amount), 0) AS paid,
              CASE WHEN t.rent > COALESCE(SUM(p.amount), 0)
                THEN t.rent - COALESCE(SUM(p.amount), 0)
                ELSE 0
              END AS balance
       FROM tenants t
       CROSS JOIN periods
       LEFT JOIN payments p
         ON p.tenant_id = t.id
        AND p.property_id = t.property_id
        AND p.period = periods.period
        AND COALESCE(p.status, 'paid') = 'paid'
       WHERE t.id = ?
         AND periods.period >= substr(t.joined_date, 1, 7)
         AND (t.checkout_date IS NULL OR periods.period <= substr(t.checkout_date, 1, 7))
       GROUP BY periods.period, t.rent
       ORDER BY periods.period ASC`
    )
    .all(fromPeriod, toPeriod, tenantId)
    .map((row): TenantLedgerEntry => {
      const data: SqliteRow = row;
      return {
        period: stringField(data, 'period'),
        rentDue: numberField(data, 'rent_due'),
        paid: numberField(data, 'paid'),
        balance: numberField(data, 'balance'),
      };
    });
}

export function getTenantStay(
  database: SqliteDatabase,
  userId: number,
  currentPeriod: string,
): TenantReadRow | undefined {
  const row = database
    .prepare(
      `SELECT t.*, r.room_number, r.floor, r.capacity, r.room_type, b.bed_number,
              pr.name AS property_name, pr.address AS property_address, pr.city AS property_city,
              pr.phone AS property_phone, pr.email AS property_email, pr.upi_id AS property_upi_id,
              pr.bank_account_name AS property_bank_account_name,
              pr.bank_account_number AS property_bank_account_number,
              pr.bank_ifsc AS property_bank_ifsc,
              COALESCE((
                SELECT SUM(p.amount)
                FROM payments p
                WHERE p.tenant_id = t.id AND p.period = ? AND COALESCE(p.status, 'paid') = 'paid'
              ), 0) AS current_month_paid
       FROM tenants t
       JOIN rooms r ON t.room_id = r.id
       JOIN beds b ON t.bed_id = b.id
       JOIN properties pr ON t.property_id = pr.id
       WHERE t.user_id = ? AND t.status = 'active'
       ORDER BY t.id DESC`
    )
    .get(currentPeriod, userId) as SqliteRow | undefined;

  if (!row) return undefined;
  const currentMonthPaid = numberField(row, 'current_month_paid');
  const tenant = { ...row };
  delete tenant.current_month_paid;
  return {
    ...tenant,
    currentPeriod,
    currentMonthPaid,
    currentMonthDue: Math.max(0, subtractRupees(numberField(row, 'rent'), currentMonthPaid)),
  };
}

export function getTenantRoommates(database: SqliteDatabase, userId: number): TenantRoommate[] | null {
  const stay = database
    .prepare("SELECT id, room_id FROM tenants WHERE user_id = ? AND status = 'active' ORDER BY id DESC")
    .get(userId) as SqliteRow | undefined;
  if (!stay) return null;

  // A roommate's phone is only visible when that tenant opted in to contact sharing.
  return database
    .prepare(
      `SELECT t.id, t.name, b.bed_number,
              CASE WHEN t.share_contact = 1 THEN t.phone ELSE NULL END AS phone
       FROM tenants t
       JOIN beds b ON t.bed_id = b.id
       WHERE t.room_id = ? AND t.status = 'active' AND t.id != ?
       ORDER BY b.bed_number ASC`
    )
    .all(numberField(stay, 'room_id'), numberField(stay, 'id'))
    .map((row): TenantRoommate => {
      const data: SqliteRow = row;
      return {
        id: numberField(data, 'id'),
        name: stringField(data, 'name'),
        phone: nullableStringField(data, 'phone'),
        bed_number: stringField(data, 'bed_number'),
      };
    });
}

function getTenantId(database: SqliteDatabase, userId: number): number | undefined {
  const row = database
    .prepare("SELECT id FROM tenants WHERE user_id = ? AND status = 'active' ORDER BY id DESC")
    .get(userId) as
    | SqliteRow
    | undefined;
  return row ? numberField(row, 'id') : undefined;
}

function getTenantRows(
  database: SqliteDatabase,
  userId: number,
  query: string,
): TenantReadRow[] | null {
  const tenantId = getTenantId(database, userId);
  if (tenantId === undefined) return null;
  return database.prepare(query).all(tenantId);
}

export function getTenantPayments(database: SqliteDatabase, userId: number): TenantReadRow[] | null {
  return getTenantRows(
    database,
    userId,
    `SELECT p.*, r.room_number, b.bed_number, pr.name AS property_name
     FROM payments p
     JOIN tenants t ON p.tenant_id = t.id
     JOIN rooms r ON t.room_id = r.id
     JOIN beds b ON t.bed_id = b.id
     JOIN properties pr ON p.property_id = pr.id
     WHERE p.tenant_id = ?
     ORDER BY p.date DESC, p.id DESC`
  );
}

export function getTenantComplaints(database: SqliteDatabase, userId: number): TenantReadRow[] | null {
  return getTenantRows(
    database,
    userId,
    `SELECT * FROM complaints
     WHERE tenant_id = ?
     ORDER BY created_at DESC`
  );
}

export function getTenantRequests(database: SqliteDatabase, userId: number): TenantReadRow[] | null {
  return getTenantRows(
    database,
    userId,
    `SELECT * FROM stay_requests
     WHERE tenant_id = ?
     ORDER BY created_at DESC, id DESC`
  );
}

export function getPropertyStayRequests(database: SqliteDatabase, propertyId: number): SqliteRow[] {
  return database.prepare(`
    SELECT sr.*, t.name AS tenant_name, r.room_number
    FROM stay_requests sr
    JOIN tenants t ON t.id = sr.tenant_id
    JOIN rooms r ON r.id = t.room_id
    WHERE sr.property_id = ?
    ORDER BY sr.created_at DESC, sr.id DESC
  `).all(propertyId);
}

export function getStayRequestScope(
  database: SqliteDatabase,
  requestId: number,
): { property_id: number } | undefined {
  const row = database.prepare('SELECT property_id FROM stay_requests WHERE id = ?').get(requestId);
  return row ? { property_id: numberField(row, 'property_id') } : undefined;
}

export function getStayRequestTenantUserId(database: SqliteDatabase, requestId: number): number | null {
  const row = database
    .prepare('SELECT t.user_id FROM stay_requests s JOIN tenants t ON t.id = s.tenant_id WHERE s.id = ?')
    .get(requestId);
  return row && typeof row.user_id === 'number' ? row.user_id : null;
}

export function getPropertyComplaints(
  database: SqliteDatabase,
  propertyId: number,
  page?: PageRequest,
): PropertyComplaint[] {
  const filters: string[] = [];
  const params: Array<number | string> = [propertyId];
  let orderBy = 'ORDER BY c.status ASC, c.created_at DESC';
  let limitClause = '';
  if (page) {
    const keyset = keysetClause(page, 'c.id', 'c.updated_at');
    filters.push(keyset.sql);
    params.push(...keyset.params, page.limit + 1);
    orderBy = keyset.orderBy;
    limitClause = 'LIMIT ?';
  }
  return database
    .prepare(
      `SELECT c.*, t.name AS tenant_name, t.phone AS tenant_phone, r.room_number
       FROM complaints c
       JOIN tenants t ON t.id = c.tenant_id
       JOIN rooms r ON r.id = t.room_id
       WHERE c.property_id = ? ${filters.join(' ')}
       ${orderBy} ${limitClause}`
    )
    .all(...params)
    .map((row): PropertyComplaint => {
      const data: SqliteRow = row;
      return {
        ...optionalFields(data, ['public_id']),
        id: numberField(data, 'id'),
        property_id: numberField(data, 'property_id'),
        tenant_id: numberField(data, 'tenant_id'),
        title: stringField(data, 'title'),
        description: stringField(data, 'description'),
        category: nullableStringField(data, 'category'),
        priority: nullableStringField(data, 'priority'),
        status: nullableStringField(data, 'status'),
        resolution_note: nullableStringField(data, 'resolution_note'),
        created_at: stringField(data, 'created_at'),
        updated_at: nullableStringField(data, 'updated_at'),
        tenant_name: stringField(data, 'tenant_name'),
        tenant_phone: stringField(data, 'tenant_phone'),
        room_number: stringField(data, 'room_number'),
      };
    });
}

export function getPropertyFinancialSummary(
  database: SqliteDatabase,
  propertyId: number,
  period: string,
): PropertyFinancialSummary {
  const totals = database
    .prepare(
      `SELECT
         COALESCE((
           SELECT SUM(t.rent) FROM tenants t
           WHERE t.property_id = ? AND t.status = 'active'
         ), 0) AS expected_rent,
         COALESCE((
           SELECT SUM(p.amount) FROM payments p
           WHERE p.property_id = ? AND p.period = ? AND COALESCE(p.status, 'paid') = 'paid'
         ), 0) AS collected_rent,
         COALESCE((
           SELECT SUM(
             CASE WHEN t.rent > COALESCE(paid.paid_amount, 0)
               THEN t.rent - COALESCE(paid.paid_amount, 0)
               ELSE 0
             END
           )
           FROM tenants t
           LEFT JOIN (
             SELECT tenant_id, SUM(amount) AS paid_amount
             FROM payments
             WHERE property_id = ? AND period = ? AND COALESCE(status, 'paid') = 'paid'
             GROUP BY tenant_id
           ) paid ON paid.tenant_id = t.id
           WHERE t.property_id = ? AND t.status = 'active'
         ), 0) AS outstanding_rent,
         COALESCE((
           SELECT SUM(e.amount) FROM expenses e
           WHERE e.property_id = ? AND strftime('%Y-%m', e.date) = ?
         ), 0) AS total_expenses,
         COALESCE((
           SELECT SUM(t.deposit) FROM tenants t
           WHERE t.property_id = ? AND t.status = 'active'
         ), 0) AS total_deposits,
         COALESCE((
           SELECT COUNT(*) FROM beds b
           JOIN rooms r ON r.id = b.room_id
           WHERE r.property_id = ?
         ), 0) AS total_beds,
         COALESCE((
           SELECT COUNT(*) FROM beds b
           JOIN rooms r ON r.id = b.room_id
           WHERE r.property_id = ? AND b.status = 'occupied'
         ), 0) AS occupied_beds`
    )
    .get(
      propertyId,
      propertyId,
      period,
      propertyId,
      period,
      propertyId,
      propertyId,
      period,
      propertyId,
      propertyId,
      propertyId,
    );

  if (!totals) {
    throw new Error('Failed to calculate property financial summary');
  }

  const expenseBreakdown = database
    .prepare(
      `SELECT category, COALESCE(SUM(amount), 0) AS cat_total
       FROM expenses
       WHERE property_id = ? AND strftime('%Y-%m', date) = ?
       GROUP BY category
       ORDER BY category ASC`
    )
    .all(propertyId, period)
    .map((row) => {
      const data: SqliteRow = row;
      return {
        category: stringField(data, 'category'),
        cat_total: numberField(data, 'cat_total'),
      };
    });

  const totalBeds = numberField(totals, 'total_beds');
  const occupiedBeds = numberField(totals, 'occupied_beds');
  const totalExpenses = numberField(totals, 'total_expenses');
  const collectedRent = numberField(totals, 'collected_rent');

  return {
    period,
    expectedRent: numberField(totals, 'expected_rent'),
    collectedRent,
    outstandingRent: numberField(totals, 'outstanding_rent'),
    totalExpenses,
    netCashFlow: subtractRupees(collectedRent, totalExpenses),
    totalDeposits: numberField(totals, 'total_deposits'),
    totalBeds,
    occupiedBeds,
    vacantBeds: totalBeds - occupiedBeds,
    occupancyRate: totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0,
    expenseBreakdown,
  };
}

export function isDatabaseReady(database: SqliteDatabase): boolean {
  try {
    database.prepare('SELECT 1').get();
    return true;
  } catch {
    return false;
  }
}

export interface TokenUserRow {
  id: number;
  role: UserRole;
  is_active: number;
  token_version: number;
  permissions: string | null;
}

export function getTokenUser(database: SqliteDatabase, userId: number): TokenUserRow | undefined {
  const row = database
    .prepare('SELECT id, role, is_active, token_version, permissions FROM users WHERE id = ?')
    .get(userId) as SqliteRow | undefined;
  if (!row) return undefined;
  return {
    id: numberField(row, 'id'),
    role: userRoleField(row),
    is_active: numberField(row, 'is_active'),
    token_version: numberField(row, 'token_version'),
    permissions: nullableStringField(row, 'permissions'),
  };
}

export interface PropertyAccessRow {
  property_id: number;
  status: string | null;
}

export function getAdminPropertyAccess(
  database: SqliteDatabase,
  propertyId: number,
  adminId: number,
): PropertyAccessRow | undefined {
  const row = database
    .prepare('SELECT id, status FROM properties WHERE id = ? AND admin_id = ?')
    .get(propertyId, adminId) as SqliteRow | undefined;
  if (!row) return undefined;
  return { property_id: numberField(row, 'id'), status: nullableStringField(row, 'status') };
}

export function getTenantPropertyAccess(
  database: SqliteDatabase,
  tenantId: number,
  userId: number,
): PropertyAccessRow | undefined {
  const row = database
    .prepare(
      `SELECT t.property_id, p.status
       FROM tenants t
       JOIN properties p ON t.property_id = p.id
       WHERE t.id = ? AND t.user_id = ?`
    )
    .get(tenantId, userId) as SqliteRow | undefined;
  if (!row) return undefined;
  return { property_id: numberField(row, 'property_id'), status: nullableStringField(row, 'status') };
}

export function hasAdminUser(database: SqliteDatabase, adminId: number): boolean {
  return Boolean(database.prepare("SELECT id FROM users WHERE id = ? AND role = 'admin'").get(adminId));
}

export interface AdminAccountRow {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  permissions: string | null;
}

export function getAdminAccount(database: SqliteDatabase, adminId: number): AdminAccountRow | undefined {
  const row = database
    .prepare("SELECT id, name, email, phone, permissions FROM users WHERE id = ? AND role = 'admin'")
    .get(adminId) as SqliteRow | undefined;
  if (!row) return undefined;
  return {
    id: numberField(row, 'id'),
    name: stringField(row, 'name'),
    email: stringField(row, 'email'),
    phone: nullableStringField(row, 'phone'),
    permissions: nullableStringField(row, 'permissions'),
  };
}

export function getPropertySummary(
  database: SqliteDatabase,
  propertyId: number,
): { id: number; name: string } | undefined {
  const row = database.prepare('SELECT id, name FROM properties WHERE id = ?').get(propertyId) as
    | SqliteRow
    | undefined;
  if (!row) return undefined;
  return { id: numberField(row, 'id'), name: stringField(row, 'name') };
}

export function getComplaintScope(
  database: SqliteDatabase,
  complaintId: number,
): { id: number; property_id: number } | undefined {
  const row = database.prepare('SELECT id, property_id FROM complaints WHERE id = ?').get(complaintId) as
    | SqliteRow
    | undefined;
  if (!row) return undefined;
  return { id: numberField(row, 'id'), property_id: numberField(row, 'property_id') };
}

export function getNoticeScope(
  database: SqliteDatabase,
  noticeId: number,
): { id: number; property_id: number; title: string } | undefined {
  const row = database.prepare('SELECT id, property_id, title FROM notices WHERE id = ?').get(noticeId) as
    | SqliteRow
    | undefined;
  if (!row) return undefined;
  return {
    id: numberField(row, 'id'),
    property_id: numberField(row, 'property_id'),
    title: stringField(row, 'title'),
  };
}

export function getExpenseScope(
  database: SqliteDatabase,
  expenseId: number,
): { property_id: number; category: string; amount: number } | undefined {
  const row = database
    .prepare('SELECT property_id, category, amount FROM expenses WHERE id = ?')
    .get(expenseId) as SqliteRow | undefined;
  if (!row) return undefined;
  return {
    property_id: numberField(row, 'property_id'),
    category: stringField(row, 'category'),
    amount: numberField(row, 'amount'),
  };
}

export function getRoomScope(
  database: SqliteDatabase,
  roomId: number,
): { property_id: number; room_number: string; capacity: number } | undefined {
  const row = database
    .prepare('SELECT property_id, room_number, capacity FROM rooms WHERE id = ?')
    .get(roomId) as SqliteRow | undefined;
  if (!row) return undefined;
  return {
    property_id: numberField(row, 'property_id'),
    room_number: stringField(row, 'room_number'),
    capacity: numberField(row, 'capacity'),
  };
}

export interface TenantRecord {
  id: number;
  property_id: number;
  status: string | null;
  rent: number;
  deposit: number | null;
}

export function getTenantRecord(database: SqliteDatabase, tenantId: number): TenantRecord | undefined {
  const row = database
    .prepare('SELECT id, property_id, status, rent, deposit FROM tenants WHERE id = ?')
    .get(tenantId) as SqliteRow | undefined;
  if (!row) return undefined;
  return {
    id: numberField(row, 'id'),
    property_id: numberField(row, 'property_id'),
    status: nullableStringField(row, 'status'),
    rent: numberField(row, 'rent'),
    deposit: nullableNumberField(row, 'deposit'),
  };
}

export interface TenantPasswordResetTarget {
  property_id: number;
  name: string;
  user_id: number | null;
}

export function getTenantPasswordResetTarget(
  database: SqliteDatabase,
  tenantId: number,
): TenantPasswordResetTarget | undefined {
  const row = database
    .prepare('SELECT property_id, name, user_id FROM tenants WHERE id = ?')
    .get(tenantId) as SqliteRow | undefined;
  if (!row) return undefined;
  return {
    property_id: numberField(row, 'property_id'),
    name: stringField(row, 'name'),
    user_id: nullableNumberField(row, 'user_id'),
  };
}
