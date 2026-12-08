import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { nowIso } from './clock.ts';
import { withImmediateTransaction } from './transactions.ts';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export const PAYMENT_METHODS = ['UPI', 'Cash', 'Bank transfer', 'Cheque', 'Other'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export class PaymentWriteError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'PaymentWriteError';
    this.statusCode = statusCode;
  }
}

export interface PaymentInput {
  propertyId: number;
  tenantId: number;
  period: string;
  amount: number;
  method: PaymentMethod;
  ref: string;
}

function nextReceiptNumber(database: SqliteDatabase, year: string): string {
  const prefix = `SD-${year}-`;
  const { count } = database
    .prepare('SELECT COUNT(*) AS count FROM payments WHERE receipt_no LIKE ?')
    .get(`${prefix}%`) as { count: number };
  let sequence = Number(count) + 1;
  while (database.prepare('SELECT 1 FROM payments WHERE receipt_no = ?').get(`${prefix}${String(sequence).padStart(3, '0')}`)) {
    sequence += 1;
  }
  return `${prefix}${String(sequence).padStart(3, '0')}`;
}

function assertActiveTenant(database: SqliteDatabase, input: PaymentInput): void {
  const tenant = database
    .prepare("SELECT 1 FROM tenants WHERE id = ? AND property_id = ? AND status = 'active'")
    .get(input.tenantId, input.propertyId);
  if (!tenant) throw new PaymentWriteError('Active tenant not found in this property', 404);

  const duplicate = database
    .prepare("SELECT 1 FROM payments WHERE property_id = ? AND LOWER(ref) = LOWER(?) AND COALESCE(status, 'paid') != 'rejected'")
    .get(input.propertyId, input.ref);
  if (duplicate) {
    throw new PaymentWriteError('A payment with this transaction reference already exists', 409);
  }
}

/** A tenant-submitted payment waits for admin verification and never counts toward rent totals until approved. */
export function submitTenantPayment(database: SqliteDatabase, input: PaymentInput, today: string): number {
  return withImmediateTransaction(database, () => {
    assertActiveTenant(database, input);
    const result = database
      .prepare(`
        INSERT INTO payments (property_id, tenant_id, period, amount, date, method, ref, receipt_no, status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
      `)
      .run(
        input.propertyId,
        input.tenantId,
        input.period,
        input.amount,
        today,
        input.method,
        input.ref,
        `PENDING-${randomUUID()}`,
        nowIso(),
      );
    return Number(result.lastInsertRowid);
  });
}

/** An admin-recorded payment is verified at entry and receives its receipt number immediately. */
export function recordVerifiedPayment(
  database: SqliteDatabase,
  input: PaymentInput,
  date: string,
  reviewerId: number,
): { id: number; receiptNo: string } {
  return withImmediateTransaction(database, () => {
    assertActiveTenant(database, input);
    const receiptNo = nextReceiptNumber(database, date.slice(0, 4));
    const now = nowIso();
    const result = database
      .prepare(`
        INSERT INTO payments
          (property_id, tenant_id, period, amount, date, method, ref, receipt_no, status, created_at, reviewed_at, reviewed_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'paid', ?, ?, ?)
      `)
      .run(
        input.propertyId,
        input.tenantId,
        input.period,
        input.amount,
        date,
        input.method,
        input.ref,
        receiptNo,
        now,
        now,
        reviewerId,
      );
    return { id: Number(result.lastInsertRowid), receiptNo };
  });
}

export function getPaymentForReview(
  database: SqliteDatabase,
  paymentId: number,
): { id: number; property_id: number; status: string } | undefined {
  return database
    .prepare("SELECT id, property_id, COALESCE(status, 'paid') AS status FROM payments WHERE id = ?")
    .get(paymentId) as { id: number; property_id: number; status: string } | undefined;
}

export function getPaymentTenantUserId(database: SqliteDatabase, paymentId: number): number | null {
  const row = database
    .prepare('SELECT t.user_id AS user_id FROM payments p JOIN tenants t ON t.id = p.tenant_id WHERE p.id = ?')
    .get(paymentId) as { user_id: number | null } | undefined;
  return row?.user_id ?? null;
}

export function reviewPayment(
  database: SqliteDatabase,
  paymentId: number,
  decision: 'approve' | 'reject',
  note: string,
  reviewerId: number,
  today: string,
): { status: 'paid' | 'rejected'; receiptNo?: string } {
  return withImmediateTransaction(database, () => {
    const payment = getPaymentForReview(database, paymentId);
    if (!payment) throw new PaymentWriteError('Payment not found', 404);
    if (payment.status !== 'pending') throw new PaymentWriteError('This payment has already been reviewed', 409);

    const now = nowIso();
    if (decision === 'reject') {
      database
        .prepare("UPDATE payments SET status = 'rejected', review_note = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ? AND status = 'pending'")
        .run(note, now, reviewerId, paymentId);
      return { status: 'rejected' };
    }

    const receiptNo = nextReceiptNumber(database, today.slice(0, 4));
    const update = database
      .prepare(`
        UPDATE payments
        SET status = 'paid', receipt_no = ?, date = ?, review_note = ?, reviewed_at = ?, reviewed_by = ?
        WHERE id = ? AND status = 'pending'
      `)
      .run(receiptNo, today, note, now, reviewerId, paymentId);
    if (Number(update.changes) !== 1) throw new PaymentWriteError('This payment has already been reviewed', 409);
    return { status: 'paid', receiptNo };
  });
}
