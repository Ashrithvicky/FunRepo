import type { Response, Router } from 'express';
import { db, logAudit } from '../db.ts';
import {
  authenticateToken,
  requireAdminPermission,
  requireRole,
  verifyPropertyAccess,
  type AuthRequest,
} from '../auth.ts';
import {
  getExpenseScope,
  getPropertyExpenses,
  getPropertyFinancialSummary,
  getPropertyReminders,
} from '../queries.ts';
import { currentPeriod } from '../clock.ts';
import { createExpense, deleteExpense } from '../operations.ts';
import { expenseCreateSchema } from '../http/schemas.ts';
import { requireExistingPropertyWrite, staffOnly, validatePeriodQuery } from '../http/middleware.ts';
import { buildPage, resolvePageRequest } from '../http/pagination.ts';
import { config } from '../config.ts';

export function registerFinanceRoutes(api: Router): void {
  api.get('/properties/:propertyId/reminders', authenticateToken, staffOnly, validatePeriodQuery, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const period = (req.query.period as string) || currentPeriod();

    const list = getPropertyReminders(db, propertyId, period).map((tenant) => {
      const digits = tenant.phone.replace(/\D/g, '');
      const cleanPhone = digits.length === 10 ? `91${digits}` : digits.replace(/^0+/, '');
      const text = `Hi ${tenant.name}, this is a friendly reminder that ₹${tenant.balance} rent is pending for ${period} for Room ${tenant.room_number} (${tenant.property_name}). Kindly clear the dues or reach out if already paid. Thank you!`;
      const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;

      return {
        ...tenant,
        whatsappUrl: waUrl,
        reminderText: text,
      };
    });

    res.json(list);
  });

  api.get('/properties/:propertyId/expenses', authenticateToken, staffOnly, validatePeriodQuery, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const period = req.query.period as string | undefined;
    const scope = ['expenses', String(propertyId), period ?? ''];
    const resolved = resolvePageRequest(req.query, config.JWT_SECRET, scope);
    if ('error' in resolved) {
      res.status(400).json({ error: resolved.error });
      return;
    }
    if (resolved.paginated) {
      const rows = getPropertyExpenses(db, propertyId, period, resolved.request);
      res.json(buildPage(rows, resolved.request, config.JWT_SECRET, scope));
      return;
    }
    res.json(getPropertyExpenses(db, propertyId, period));
  });

  api.post('/properties/:propertyId/expenses', authenticateToken, requireRole('superadmin', 'admin'), requireExistingPropertyWrite, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    const parsedBody = expenseCreateSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Category, amount, date, and note are required' });
      return;
    }
    const expense = parsedBody.data;

    const id = createExpense(db, {
      propertyId,
      category: expense.category,
      amount: expense.amount,
      date: expense.date,
      note: expense.note,
    });

    logAudit(req.user!.id, 'ADD_EXPENSE', `${expense.category}: ₹${expense.amount} (${expense.note})`, req.ip);
    res.status(201).json({ id, message: 'Expense recorded' });
  });

  api.delete('/expenses/:id', authenticateToken, requireRole('superadmin', 'admin'), requireAdminPermission('canDeleteRecords', 'delete records'), (req: AuthRequest, res: Response) => {
    const expenseId = Number(req.params.id);
    const expense = getExpenseScope(db, expenseId);
    if (!expense) {
      res.status(404).json({ error: 'Expense not found' });
      return;
    }

    if (!verifyPropertyAccess(req, expense.property_id, { write: true })) {
      res.status(403).json({ error: 'Access denied or property is archived' });
      return;
    }

    deleteExpense(db, expenseId);
    logAudit(req.user!.id, 'DELETE_EXPENSE', `Deleted ${expense.category} expense of ₹${expense.amount}`, req.ip);
    res.json({ message: 'Expense deleted' });
  });

  api.get('/properties/:propertyId/reports/summary', authenticateToken, staffOnly, validatePeriodQuery, (req: AuthRequest, res: Response) => {
    const propertyId = Number(req.params.propertyId);
    if (!verifyPropertyAccess(req, propertyId)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }

    const period = (req.query.period as string) || currentPeriod();

    res.json(getPropertyFinancialSummary(db, propertyId, period));
  });
}
