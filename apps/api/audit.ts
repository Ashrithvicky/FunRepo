import { DatabaseSync } from 'node:sqlite';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export interface AuditLogFilters {
  action?: string;
  userId?: number;
  // Inclusive ISO timestamps (already normalised by the caller).
  from?: string;
  to?: string;
}

export interface AuditLogEntry {
  id: number;
  user_id: number | null;
  user_name: string | null;
  user_email: string | null;
  user_role: string | null;
  action: string;
  details: string | null;
  ip: string | null;
  created_at: string;
}

/** Newest first; fetches limit + 1 rows so the caller can tell whether another page exists. */
export function getAuditLogs(
  database: SqliteDatabase,
  filters: AuditLogFilters,
  page: { limit: number; beforeId?: number },
): AuditLogEntry[] {
  const where: string[] = [];
  const params: Array<number | string> = [];
  if (filters.action !== undefined) {
    where.push('a.action = ?');
    params.push(filters.action);
  }
  if (filters.userId !== undefined) {
    where.push('a.user_id = ?');
    params.push(filters.userId);
  }
  if (filters.from !== undefined) {
    where.push('a.created_at >= ?');
    params.push(filters.from);
  }
  if (filters.to !== undefined) {
    where.push('a.created_at <= ?');
    params.push(filters.to);
  }
  if (page.beforeId !== undefined) {
    where.push('a.id < ?');
    params.push(page.beforeId);
  }
  return database
    .prepare(
      `SELECT a.id, a.user_id, u.name AS user_name, u.email AS user_email, u.role AS user_role,
              a.action, a.details, a.ip, a.created_at
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.user_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY a.id DESC
       LIMIT ?`,
    )
    .all(...params, page.limit + 1)
    .map((row): AuditLogEntry => {
      const data: Record<string, unknown> = row;
      return {
        id: Number(data.id),
        user_id: data.user_id === null ? null : Number(data.user_id),
        user_name: (data.user_name as string | null) ?? null,
        user_email: (data.user_email as string | null) ?? null,
        user_role: (data.user_role as string | null) ?? null,
        action: String(data.action),
        details: (data.details as string | null) ?? null,
        ip: (data.ip as string | null) ?? null,
        created_at: String(data.created_at),
      };
    });
}
