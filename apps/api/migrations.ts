import { DatabaseSync } from 'node:sqlite';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

// Kept free of the db.ts singleton so the migrations can run against any database (e.g. in-memory tests).
const UUID_V4_SQL = `lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
  substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', abs(random()) % 4 + 1, 1) ||
  substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))`;

export const PUBLIC_ID_TABLES = [
  'users',
  'properties',
  'rooms',
  'beds',
  'tenants',
  'payments',
  'expenses',
  'complaints',
  'notices',
  'stay_requests',
] as const;

export const UPDATED_AT_TABLES = ['tenants', 'payments', 'expenses', 'notices', 'rooms', 'complaints', 'stay_requests'] as const;

const NOW_SQL = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

function columnNames(database: SqliteDatabase, table: string): string[] {
  return (database.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((column) => column.name);
}

/** Adds a UUID-style public_id next to the integer key; the trigger fills it for every insert site. */
export function migratePublicIds(database: SqliteDatabase): void {
  for (const table of PUBLIC_ID_TABLES) {
    const columns = columnNames(database, table);
    if (columns.length === 0) continue;
    if (!columns.includes('public_id')) database.exec(`ALTER TABLE ${table} ADD COLUMN public_id TEXT;`);
    database.exec(`UPDATE ${table} SET public_id = ${UUID_V4_SQL} WHERE public_id IS NULL;`);
    database.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_${table}_public_id ON ${table}(public_id);
      CREATE TRIGGER IF NOT EXISTS trg_${table}_public_id AFTER INSERT ON ${table}
      WHEN NEW.public_id IS NULL
      BEGIN
        UPDATE ${table} SET public_id = ${UUID_V4_SQL} WHERE id = NEW.id;
      END;
    `);
  }
}

/** Maintains updated_at for delta sync (updated_since) through triggers, so no write site needs changing. */
export function migrateUpdatedAt(database: SqliteDatabase): void {
  for (const table of UPDATED_AT_TABLES) {
    const columns = columnNames(database, table);
    if (columns.length === 0) continue;
    if (!columns.includes('updated_at')) database.exec(`ALTER TABLE ${table} ADD COLUMN updated_at TEXT;`);
    const sources = ['updated_at', ...(columns.includes('reviewed_at') ? ['reviewed_at'] : []), 'created_at'];
    database.exec(`UPDATE ${table} SET updated_at = COALESCE(${sources.join(', ')}) WHERE updated_at IS NULL;`);
    database.exec(`
      CREATE INDEX IF NOT EXISTS idx_${table}_updated_at ON ${table}(updated_at, id);
      CREATE TRIGGER IF NOT EXISTS trg_${table}_updated_at_insert AFTER INSERT ON ${table}
      WHEN NEW.updated_at IS NULL
      BEGIN
        UPDATE ${table} SET updated_at = ${NOW_SQL} WHERE id = NEW.id;
      END;
      CREATE TRIGGER IF NOT EXISTS trg_${table}_updated_at_update AFTER UPDATE ON ${table}
      WHEN NEW.updated_at IS OLD.updated_at
      BEGIN
        UPDATE ${table} SET updated_at = ${NOW_SQL} WHERE id = NEW.id;
      END;
    `);
  }
}
