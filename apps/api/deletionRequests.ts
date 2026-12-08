import { DatabaseSync } from 'node:sqlite';
import { nowIso } from './clock.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export function createDeletionRequest(database: SqliteDatabase, userId: number, reason: string): number | null {
  const result = database.prepare(`
    INSERT INTO account_deletion_requests (user_id, reason, created_at)
    SELECT ?, ?, ?
    WHERE NOT EXISTS (
      SELECT 1 FROM account_deletion_requests WHERE user_id = ? AND status = 'pending'
    )
  `).run(userId, reason, nowIso(), userId);
  return Number(result.changes) === 1 ? Number(result.lastInsertRowid) : null;
}

export function getOwnDeletionRequests(database: SqliteDatabase, userId: number) {
  return database.prepare(`
    SELECT id, reason, status, review_note, created_at, reviewed_at
    FROM account_deletion_requests WHERE user_id = ? ORDER BY id DESC
  `).all(userId);
}

export function getDeletionReviewQueue(database: SqliteDatabase) {
  return database.prepare(`
    SELECT r.id, r.user_id, u.name AS user_name, u.email AS user_email, u.role AS user_role,
           r.reason, r.status, r.review_note, r.created_at, r.reviewed_at
    FROM account_deletion_requests r
    LEFT JOIN users u ON u.id = r.user_id
    ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.id DESC
  `).all();
}

export function reviewDeletionRequest(
  database: SqliteDatabase,
  requestId: number,
  reviewerId: number,
  decision: 'approve' | 'reject',
  note: string,
): 'reviewed' | 'not_found' | 'already_reviewed' {
  const result = database.prepare(`
    UPDATE account_deletion_requests
    SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ?
    WHERE id = ? AND status = 'pending'
  `).run(decision === 'approve' ? 'approved' : 'rejected', note, reviewerId, nowIso(), requestId);
  if (Number(result.changes) === 1) return 'reviewed';
  return database.prepare('SELECT id FROM account_deletion_requests WHERE id = ?').get(requestId)
    ? 'already_reviewed'
    : 'not_found';
}
