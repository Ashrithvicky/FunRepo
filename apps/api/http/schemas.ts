import { z } from 'zod';
import { PAYMENT_METHODS } from '../payments.ts';
import { parseRupeesInput } from '../money.ts';
import { STRONG_PASSWORD_RULE, newPasswordSchema } from '@staydesk/shared/schemas';
export { profileUpdateSchema, newPasswordSchema, tenantApplicationSchema } from '@staydesk/shared/schemas';

export const isoDateSchema = z.string().refine((value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});
export const availabilityQuerySchema = z
  .object({
    startDate: isoDateSchema,
    endDate: isoDateSchema,
  })
  .refine((value) => value.endDate >= value.startDate);
export const billingPeriodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const periodOrdinal = (period: string) => {
  const [year, month] = period.split('-').map(Number);
  return year * 12 + month - 1;
};
export const tenantLedgerQuerySchema = z
  .object({
    fromPeriod: billingPeriodSchema,
    toPeriod: billingPeriodSchema,
  })
  .refine((value) => value.toPeriod >= value.fromPeriod)
  .refine((value) => periodOrdinal(value.toPeriod) - periodOrdinal(value.fromPeriod) <= 240);
const MONEY_STRING = /^\d{1,9}(\.\d{1,2})?$/;
export const nonNegativeNumberSchema = z
  .union([z.number(), z.string().trim().regex(MONEY_STRING, 'Enter an amount with at most two decimal places')])
  .transform((value) => Number(value))
  .pipe(z.number().finite().min(0).max(999_999_999.99).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6, 'At most two decimal places'));
export const tenantCreateSchema = z
  .object({
    name: z.string().trim().min(1),
    phone: z.string().trim().min(1),
    email: z.union([z.string().trim().email(), z.literal('')]).optional(),
    roomId: z.coerce.number().int().positive(),
    bedId: z.coerce.number().int().positive(),
    rent: nonNegativeNumberSchema,
    deposit: nonNegativeNumberSchema.optional().default(0),
    joinedDate: isoDateSchema,
    idType: z.string().trim().optional().default('Not recorded'),
    idDetail: z.string().trim().optional().default(''),
    emergencyName: z.string().trim().optional(),
    emergencyPhone: z.string().trim().optional(),
    emergency_name: z.string().trim().optional(),
    emergency_phone: z.string().trim().optional(),
    shareContact: z.boolean().optional().default(false),
    createPortalAccount: z.boolean().optional().default(false),
  })
  .transform(({ emergency_name, emergency_phone, ...tenant }) => ({
    ...tenant,
    emergencyName: tenant.emergencyName || emergency_name || '',
    emergencyPhone: tenant.emergencyPhone || emergency_phone || '',
  }));
export const roomCreateSchema = z.object({
  roomNumber: z.string().trim().min(1),
  floor: z.coerce.number().int().min(0).max(20).optional().default(1),
  capacity: z.coerce.number().int().min(1).max(12),
  rentPerBed: nonNegativeNumberSchema.optional(),
  roomType: z.string().trim().min(1).optional().default('Non-AC'),
  hasBathroom: z.boolean().optional().default(false),
});
export const checkoutRequestSchema = z.object({
  checkoutDate: isoDateSchema.optional(),
});
export const tenantUpdateSchema = z
  .object({
    name: z.string().trim().min(1),
    phone: z.string().trim().min(1),
    email: z.union([z.string().trim().email(), z.literal('')]).optional(),
    rent: nonNegativeNumberSchema,
    deposit: nonNegativeNumberSchema.optional().default(0),
    idType: z.string().trim().optional().default('Not recorded'),
    idDetail: z.string().trim().optional().default(''),
    emergencyName: z.string().trim().optional(),
    emergencyPhone: z.string().trim().optional(),
    emergency_name: z.string().trim().optional(),
    emergency_phone: z.string().trim().optional(),
    shareContact: z.boolean().optional().default(false),
  })
  .transform(({ emergency_name, emergency_phone, ...tenant }) => ({
    ...tenant,
    emergencyName: tenant.emergencyName || emergency_name || '',
    emergencyPhone: tenant.emergencyPhone || emergency_phone || '',
  }));
export const expenseCreateSchema = z.object({
  category: z.string().trim().min(1),
  amount: nonNegativeNumberSchema,
  date: isoDateSchema,
  note: z.string().trim().min(1),
});
export const complaintStatusSchema = z.object({
  status: z.enum(['pending', 'in_progress', 'resolved']),
  resolutionNote: z.string().trim().optional().default(''),
});
export const noticeCreateSchema = z.object({
  title: z.string().trim().min(1),
  message: z.string().trim().min(1),
  priority: z.string().trim().min(1).optional().default('normal'),
});
export const tenantComplaintCreateSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  category: z.string().trim().min(1).optional().default('General'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
});
export const tenantRequestCreateSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  request_type: z.enum(['Bed Change', 'Room Change', 'Visitor', 'Move Out']),
  target_date: z.union([isoDateSchema, z.literal('')]).optional().transform((value) => value || null),
});
export const stayRequestReviewSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(500).optional().default(''),
});
export const assignmentIdSchema = z.preprocess(
  (value) => (value === '' || value === null ? null : value),
  z
    .union([
      z.number().int().positive(),
      z.string().regex(/^[1-9]\d*$/).transform(Number),
    ])
    .nullable(),
);
export const optionalTextSchema = (maxLength: number) =>
  z.union([z.string().trim().max(maxLength), z.null()]).optional().transform((value) => value ?? '');
export const propertyWriteSchema = z.object({
  name: z.string().trim().min(1).max(120),
  address: optionalTextSchema(500),
  city: optionalTextSchema(120),
  phone: optionalTextSchema(50),
  email: optionalTextSchema(254),
  upi_id: optionalTextSchema(120),
  bank_account_name: optionalTextSchema(120),
  bank_account_number: optionalTextSchema(64),
  bank_ifsc: optionalTextSchema(20).transform((value) => value.toUpperCase()),
  adminId: assignmentIdSchema.optional(),
});
export const adminPermissionsSchema = z
  .object({
    canEditRentDeposit: z.boolean().optional(),
    canDeleteRecords: z.boolean().optional(),
    canExportBackup: z.boolean().optional(),
  })
  .optional();
export const adminSignupSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().min(1).max(50),
  password: z.string().regex(STRONG_PASSWORD_RULE),
  requestedPropertyId: z.string().trim().max(120).optional().default(''),
});
export const adminCreateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(50).optional().default(''),
  password: z.string().min(6).max(128),
  propertyId: assignmentIdSchema.optional(),
  permissions: adminPermissionsSchema,
});
export const adminUpdateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(50).optional(),
  propertyId: assignmentIdSchema.optional(),
  permissions: adminPermissionsSchema,
});
export const adminStatusSchema = z.object({ isActive: z.boolean() });
export const adminResetAccessSchema = z.object({
  password: z.string().trim().pipe(z.union([z.literal(''), z.string().min(6).max(128)])).optional(),
});
export const adminApprovalSchema = z.object({
  propertyId: assignmentIdSchema.optional(),
  permissions: adminPermissionsSchema,
});
export const adminRejectionSchema = z.object({
  note: z.string().trim().max(1000).optional(),
});
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: newPasswordSchema,
});
export const paymentPeriodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const paymentAmountSchema = z
  .union([z.number(), z.string().trim().min(1)])
  .transform((value, context) => {
    const parsed = parseRupeesInput(value);
    if (parsed === null) {
      context.issues.push({ code: 'custom', message: 'Amount must have at most 2 decimal places', input: value });
      return z.NEVER;
    }
    return parsed;
  })
  .pipe(z.number().positive().max(10_000_000));
export const paymentMethodSchema = z.enum(PAYMENT_METHODS);
export const tenantPaymentSubmitSchema = z.object({
  amount: paymentAmountSchema,
  ref: z.string().trim().min(3).max(120),
  method: paymentMethodSchema.optional().default('UPI'),
  period: paymentPeriodSchema.optional(),
});
export const paymentRecordSchema = z.object({
  tenantId: z.coerce.number().int().positive(),
  period: paymentPeriodSchema,
  amount: paymentAmountSchema,
  method: paymentMethodSchema,
  ref: z.string().trim().min(1).max(120),
  date: isoDateSchema.optional(),
});
export const paymentReviewSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  note: z.string().trim().max(500).optional().default(''),
});
export const sharingRatesSchema = z.object({
  rates: z
    .array(z.object({
      capacity: z.coerce.number().int().min(1).max(12),
      rentPerBed: nonNegativeNumberSchema,
    }))
    .refine((rates) => new Set(rates.map((rate) => rate.capacity)).size === rates.length),
});
