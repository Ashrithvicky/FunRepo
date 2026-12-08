import { DatabaseSync } from 'node:sqlite';
import { nowIso } from './clock.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export function createExpense(
  database: SqliteDatabase,
  input: { propertyId: number; category: string; amount: number; date: string; note: string },
): number {
  const result = database
    .prepare(`
      INSERT INTO expenses (property_id, category, amount, date, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    .run(input.propertyId, input.category, input.amount, input.date, input.note, nowIso());
  return Number(result.lastInsertRowid);
}

export function deleteExpense(database: SqliteDatabase, expenseId: number): void {
  database.prepare('DELETE FROM expenses WHERE id = ?').run(expenseId);
}

export function createNotice(
  database: SqliteDatabase,
  input: { propertyId: number; title: string; message: string; priority: string },
): number {
  const result = database
    .prepare(`
      INSERT INTO notices (property_id, title, message, priority, created_at)
      VALUES (?, ?, ?, ?, ?)
    `)
    .run(input.propertyId, input.title, input.message, input.priority, nowIso());
  return Number(result.lastInsertRowid);
}

export function deleteNotice(database: SqliteDatabase, noticeId: number): void {
  database.prepare('DELETE FROM notices WHERE id = ?').run(noticeId);
}

export function updateComplaintStatus(
  database: SqliteDatabase,
  complaintId: number,
  status: string,
  resolutionNote: string,
): void {
  database
    .prepare(`
      UPDATE complaints
      SET status = ?, resolution_note = ?, updated_at = ?
      WHERE id = ?
    `)
    .run(status, resolutionNote || '', nowIso(), complaintId);
}

export function createComplaint(
  database: SqliteDatabase,
  input: {
    propertyId: number;
    tenantId: number;
    title: string;
    description: string;
    category: string;
    priority: string;
  },
): number {
  const result = database
    .prepare(`
      INSERT INTO complaints (property_id, tenant_id, title, description, category, priority, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
    `)
    .run(
      input.propertyId,
      input.tenantId,
      input.title,
      input.description,
      input.category,
      input.priority,
      nowIso(),
    );
  return Number(result.lastInsertRowid);
}

export function createStayRequest(
  database: SqliteDatabase,
  input: {
    propertyId: number;
    tenantId: number;
    requestType: string;
    title: string;
    description: string;
    targetDate: string | null;
  },
): number {
  const result = database
    .prepare(`
      INSERT INTO stay_requests (property_id, tenant_id, request_type, title, description, target_date, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)
    `)
    .run(
      input.propertyId,
      input.tenantId,
      input.requestType,
      input.title,
      input.description,
      input.targetDate,
      nowIso(),
    );
  return Number(result.lastInsertRowid);
}

export function reviewStayRequest(
  database: SqliteDatabase,
  requestId: number,
  decision: 'approve' | 'reject',
  remark: string,
): boolean {
  const result = database.prepare(`
    UPDATE stay_requests SET status = ?, admin_remark = ?, updated_at = ?
    WHERE id = ? AND status IN ('pending', 'in_progress')
  `).run(decision === 'approve' ? 'approved' : 'rejected', remark, nowIso(), requestId);
  return Number(result.changes) === 1;
}
