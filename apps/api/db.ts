import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { config } from './config.ts';
import { nowIso } from './clock.ts';
import {
  migratePublicIds as runPublicIdMigration,
  migrateUpdatedAt as runUpdatedAtMigration,
} from './migrations.ts';
import { purgeExpiredRefreshTokens } from './refreshTokens.ts';
import { IDEMPOTENCY_SCHEMA_SQL, deleteExpiredIdempotencyKeys } from './idempotency.ts';
import { INVITATION_SCHEMA_SQL } from './invitations.ts';
import { APPLICATION_SCHEMA_SQL } from './applications.ts';
import { OPERATOR_SCHEMA_SQL } from './operators.ts';
import { RECOVERY_SCHEMA_SQL } from './accountRecovery.ts';
import { PUSH_TOKEN_SCHEMA_SQL } from './pushTokens.ts';

const dbPath = config.DB_PATH;
const dataDir = path.dirname(dbPath);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

export const db = new DatabaseSync(dbPath);

// Enable WAL mode & foreign keys
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('superadmin', 'admin', 'tenant')),
      phone TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      token_version INTEGER NOT NULL DEFAULT 1,
      permissions TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS properties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      address TEXT,
      city TEXT,
      phone TEXT,
      email TEXT,
      upi_id TEXT,
      bank_account_name TEXT,
      bank_account_number TEXT,
      bank_ifsc TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived')),
      admin_id INTEGER,
      created_at TEXT NOT NULL,
      FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL,
      room_number TEXT NOT NULL,
      floor INTEGER DEFAULT 1,
      capacity INTEGER NOT NULL DEFAULT 2,
      rent_per_bed REAL DEFAULT 6000,
      room_type TEXT DEFAULT 'Non-AC',
      has_bathroom INTEGER DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
      UNIQUE(property_id, room_number)
    );

    CREATE TABLE IF NOT EXISTS beds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id INTEGER NOT NULL,
      bed_number TEXT NOT NULL,
      status TEXT DEFAULT 'vacant' CHECK(status IN ('vacant', 'occupied', 'maintenance')),
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
      UNIQUE(room_id, bed_number)
    );

    CREATE TABLE IF NOT EXISTS tenants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      property_id INTEGER NOT NULL,
      room_id INTEGER NOT NULL,
      bed_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      id_type TEXT DEFAULT 'Not recorded',
      id_detail TEXT,
      emergency_name TEXT,
      emergency_phone TEXT,
      share_contact INTEGER DEFAULT 0,
      rent REAL NOT NULL,
      deposit REAL DEFAULT 0,
      joined_date TEXT NOT NULL,
      checkout_date TEXT,
      status TEXT DEFAULT 'active' CHECK(status IN ('active', 'checkedout')),
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
      FOREIGN KEY (room_id) REFERENCES rooms(id),
      FOREIGN KEY (bed_id) REFERENCES beds(id)
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL,
      tenant_id INTEGER NOT NULL,
      period TEXT NOT NULL,
      amount REAL NOT NULL,
      date TEXT NOT NULL,
      method TEXT NOT NULL CHECK(method IN ('UPI', 'Cash', 'Bank transfer', 'Cheque', 'Other')),
      ref TEXT NOT NULL,
      receipt_no TEXT UNIQUE NOT NULL,
      status TEXT DEFAULT 'paid',
      created_at TEXT NOT NULL,
      review_note TEXT,
      reviewed_at TEXT,
      reviewed_by INTEGER,
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL,
      category TEXT NOT NULL,
      amount REAL NOT NULL,
      date TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL,
      tenant_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT DEFAULT 'General',
      priority TEXT DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high', 'urgent')),
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'in_progress', 'resolved')),
      resolution_note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT,
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      priority TEXT DEFAULT 'normal',
      created_at TEXT NOT NULL,
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS stay_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL,
      tenant_id INTEGER NOT NULL,
      request_type TEXT NOT NULL CHECK(request_type IN ('Bed Change', 'Room Change', 'Visitor', 'Move Out')),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      target_date TEXT,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'in_progress', 'approved', 'rejected', 'completed')),
      admin_remark TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT,
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
      FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admin_signup_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      requested_property_id TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      reviewer_note TEXT,
      assigned_property_id INTEGER,
      created_at TEXT NOT NULL,
      reviewed_at TEXT,
      FOREIGN KEY (assigned_property_id) REFERENCES properties(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS account_deletion_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      review_note TEXT NOT NULL DEFAULT '',
      reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_account_deletion_pending_user
      ON account_deletion_requests(user_id) WHERE status = 'pending';

    CREATE TABLE IF NOT EXISTS property_sharing_rents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER NOT NULL,
      capacity INTEGER NOT NULL CHECK(capacity >= 1 AND capacity <= 12),
      rent_per_bed REAL NOT NULL CHECK(rent_per_bed >= 0),
      updated_at TEXT NOT NULL,
      FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE CASCADE,
      UNIQUE(property_id, capacity)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      details TEXT,
      ip TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_rooms_property ON rooms(property_id);
    CREATE INDEX IF NOT EXISTS idx_beds_room ON beds(room_id);
    CREATE INDEX IF NOT EXISTS idx_tenants_property ON tenants(property_id);
    CREATE INDEX IF NOT EXISTS idx_tenants_room ON tenants(room_id);
    CREATE INDEX IF NOT EXISTS idx_payments_property ON payments(property_id);
    CREATE INDEX IF NOT EXISTS idx_payments_period ON payments(period);
    CREATE INDEX IF NOT EXISTS idx_expenses_property ON expenses(property_id);
    CREATE INDEX IF NOT EXISTS idx_complaints_property ON complaints(property_id);
    CREATE INDEX IF NOT EXISTS idx_stay_requests_tenant ON stay_requests(tenant_id);
    CREATE INDEX IF NOT EXISTS idx_stay_requests_property ON stay_requests(property_id);
    CREATE INDEX IF NOT EXISTS idx_sharing_rents_property ON property_sharing_rents(property_id);
    CREATE INDEX IF NOT EXISTS idx_tenants_user ON tenants(user_id);
    CREATE INDEX IF NOT EXISTS idx_tenants_property_status ON tenants(property_id, status);
    CREATE INDEX IF NOT EXISTS idx_tenants_bed_dates ON tenants(bed_id, joined_date, checkout_date);
    CREATE INDEX IF NOT EXISTS idx_payments_property_period_tenant ON payments(property_id, period, tenant_id);
    CREATE INDEX IF NOT EXISTS idx_expenses_property_date ON expenses(property_id, date);
    CREATE INDEX IF NOT EXISTS idx_complaints_property_status_created ON complaints(property_id, status, created_at);
  `);
  db.exec(INVITATION_SCHEMA_SQL);
  db.exec(APPLICATION_SCHEMA_SQL);
  db.exec(OPERATOR_SCHEMA_SQL);
  db.exec(RECOVERY_SCHEMA_SQL);
  db.exec(PUSH_TOKEN_SCHEMA_SQL);

  migrateOwnerRoleToAdmin();
  migratePropertiesWithoutCode();
  migratePortfolioAndAdminGovernance();
  migratePaymentReview();
  migrateIdempotencyKeys();  migratePublicIds();
  migrateUpdatedAt();
}

function migratePublicIds() {
  runPublicIdMigration(db);
}

function migrateUpdatedAt() {
  runUpdatedAtMigration(db);
  migrateRefreshTokens();
}

function migrateRefreshTokens() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      family_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      token_version INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      revoked_at TEXT,
      replaced_by_id INTEGER,
      user_agent TEXT,
      ip TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family ON refresh_tokens(family_id);
  `);
  purgeExpiredRefreshTokens(db);
}

function migrateIdempotencyKeys() {
  db.exec(IDEMPOTENCY_SCHEMA_SQL);
  deleteExpiredIdempotencyKeys(db, nowIso());
}

function migratePaymentReview() {
  const columns = db.prepare('PRAGMA table_info(payments)').all() as { name: string }[];
  for (const [name, type] of [
    ['review_note', 'TEXT'],
    ['reviewed_at', 'TEXT'],
    ['reviewed_by', 'INTEGER'],
  ] as const) {
    if (!columns.some((column) => column.name === name)) {
      db.exec(`ALTER TABLE payments ADD COLUMN ${name} ${type};`);
    }
  }
}

function migrateOwnerRoleToAdmin() {
  const usersTableRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as { sql?: string } | undefined;
  const hasOwnerRoleCheck = Boolean(usersTableRow?.sql && usersTableRow.sql.includes("'owner'"));

  const propColumns = db.prepare('PRAGMA table_info(properties)').all() as { name: string }[];
  const hasOwnerIdCol =
    propColumns.some((column) => column.name === 'owner_id') &&
    !propColumns.some((column) => column.name === 'admin_id');

  if (!hasOwnerRoleCheck && !hasOwnerIdCol) return;

  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    db.exec('BEGIN IMMEDIATE;');

    if (hasOwnerRoleCheck) {
      db.exec(`
        CREATE TABLE users_replacement (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('superadmin', 'admin', 'tenant')),
          phone TEXT,
          created_at TEXT NOT NULL
        );

        INSERT INTO users_replacement (id, name, email, password_hash, role, phone, created_at)
        SELECT
          id,
          name,
          email,
          password_hash,
          CASE WHEN role = 'owner' THEN 'admin' ELSE role END,
          phone,
          created_at
        FROM users;

        DROP TABLE users;
        ALTER TABLE users_replacement RENAME TO users;
      `);

      const existingAdminDemo = db.prepare('SELECT id FROM users WHERE email = ?').get('admin@staydesk.in');
      if (!existingAdminDemo) {
        const adminHash = bcrypt.hashSync('Admin@123', 10);
        db.prepare('UPDATE users SET email = ?, password_hash = ? WHERE email = ?')
          .run('admin@staydesk.in', adminHash, 'owner@staydesk.in');
      }
    }

    if (hasOwnerIdCol) {
      db.exec(`
        CREATE TABLE properties_replacement (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          address TEXT,
          city TEXT,
          admin_id INTEGER NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE CASCADE
        );

        INSERT INTO properties_replacement (id, name, address, city, admin_id, created_at)
        SELECT id, name, address, city, owner_id, created_at FROM properties;

        DROP TABLE properties;
        ALTER TABLE properties_replacement RENAME TO properties;
      `);
    }

    db.exec('COMMIT;');
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }

  const violations = db.prepare('PRAGMA foreign_key_check').all();
  if (violations.length > 0) {
    throw new Error('Admin role schema migration left foreign-key violations.');
  }
}

function migratePropertiesWithoutCode() {
  const columns = db.prepare('PRAGMA table_info(properties)').all() as { name: string }[];
  if (!columns.some((column) => column.name === 'code')) return;

  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    db.exec('BEGIN IMMEDIATE;');
    db.exec(`
      CREATE TABLE properties_replacement (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        address TEXT,
        city TEXT,
        admin_id INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE CASCADE
      );

      INSERT INTO properties_replacement (id, name, address, city, admin_id, created_at)
      SELECT
        id,
        CASE WHEN name = 'StayDesk Main Street PG' THEN 'Demo Property' ELSE name END,
        address,
        city,
        admin_id,
        created_at
      FROM properties;

      DROP TABLE properties;
      ALTER TABLE properties_replacement RENAME TO properties;
    `);
    db.exec('COMMIT;');
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }

  const violations = db.prepare('PRAGMA foreign_key_check').all();
  if (violations.length > 0) {
    throw new Error('Property schema migration left foreign-key violations.');
  }
}

function migratePortfolioAndAdminGovernance() {
  const userCols = db.prepare('PRAGMA table_info(users)').all() as { name: string }[];
  if (!userCols.some((c) => c.name === 'is_active')) {
    db.exec('ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;');
  }
  if (!userCols.some((c) => c.name === 'token_version')) {
    db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1;');
  }
  if (!userCols.some((c) => c.name === 'permissions')) {
    db.exec('ALTER TABLE users ADD COLUMN permissions TEXT;');
  }

  const propTableRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'properties'")
    .get() as { sql?: string } | undefined;
  const propCols = db.prepare('PRAGMA table_info(properties)').all() as { name: string }[];
  const needsPropertyRebuild = Boolean(
    propTableRow?.sql &&
      (propTableRow.sql.includes('ON DELETE CASCADE') ||
        propTableRow.sql.includes('admin_id INTEGER NOT NULL') ||
        !propCols.some((c) => c.name === 'status') ||
        !propCols.some((c) => c.name === 'upi_id'))
  );

  if (needsPropertyRebuild) {
    const hasPhone = propCols.some((c) => c.name === 'phone');
    const hasEmail = propCols.some((c) => c.name === 'email');
    const hasUpi = propCols.some((c) => c.name === 'upi_id');
    const hasBankName = propCols.some((c) => c.name === 'bank_account_name');
    const hasBankNum = propCols.some((c) => c.name === 'bank_account_number');
    const hasBankIfsc = propCols.some((c) => c.name === 'bank_ifsc');
    const hasStatus = propCols.some((c) => c.name === 'status');

    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      db.exec('BEGIN IMMEDIATE;');
      db.exec(`
        CREATE TABLE properties_replacement (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          address TEXT,
          city TEXT,
          phone TEXT,
          email TEXT,
          upi_id TEXT,
          bank_account_name TEXT,
          bank_account_number TEXT,
          bank_ifsc TEXT,
          status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived')),
          admin_id INTEGER,
          created_at TEXT NOT NULL,
          FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE SET NULL
        );

        INSERT INTO properties_replacement (
          id, name, address, city, phone, email, upi_id,
          bank_account_name, bank_account_number, bank_ifsc, status, admin_id, created_at
        )
        SELECT
          id,
          name,
          address,
          city,
          ${hasPhone ? 'phone' : 'NULL'},
          ${hasEmail ? 'email' : 'NULL'},
          ${hasUpi ? 'upi_id' : 'NULL'},
          ${hasBankName ? 'bank_account_name' : 'NULL'},
          ${hasBankNum ? 'bank_account_number' : 'NULL'},
          ${hasBankIfsc ? 'bank_ifsc' : 'NULL'},
          ${hasStatus ? "COALESCE(status, 'active')" : "'active'"},
          admin_id,
          created_at
        FROM properties;

        DROP TABLE properties;
        ALTER TABLE properties_replacement RENAME TO properties;
      `);

      // Enforce 1-to-1 Admin -> Property invariant for existing rows:
      // Keep the lowest property id for each admin_id and unassign extra properties.
      const props = db.prepare('SELECT id, admin_id FROM properties WHERE admin_id IS NOT NULL ORDER BY id ASC').all() as {
        id: number;
        admin_id: number;
      }[];
      const seenAdmins = new Set<number>();
      for (const prop of props) {
        if (seenAdmins.has(prop.admin_id)) {
          db.prepare('UPDATE properties SET admin_id = NULL WHERE id = ?').run(prop.id);
        } else {
          seenAdmins.add(prop.admin_id);
        }
      }

      db.exec('COMMIT;');
    } catch (error) {
      db.exec('ROLLBACK;');
      throw error;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }

    const violations = db.prepare('PRAGMA foreign_key_check').all();
    if (violations.length > 0) {
      throw new Error('Portfolio property migration left foreign-key violations.');
    }
  }
}

export function logAudit(userId: number | null, action: string, details?: string, ip?: string) {
  try {
    const stmt = db.prepare('INSERT INTO audit_logs (user_id, action, details, ip, created_at) VALUES (?, ?, ?, ?, ?)');
    stmt.run(userId, action, details || '', ip || '', nowIso());
  } catch (e) {
    console.error('Audit log error:', e);
  }
}
