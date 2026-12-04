import React, { useState, useEffect } from 'react';
import { Property, Expense, FinancialSummary } from '../../types';
import { api } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { CardSkeleton, StatCardSkeleton, InlineSpinner } from '../../components/LoadingStates';
import { MonthYearPicker } from '../../components/MonthYearPicker';
import { Plus, Trash2, TrendingUp, IndianRupee, AlertCircle } from 'lucide-react';

interface ExpensesReportsViewProps {
  property: Property;
  onOpenAddExpense: () => void;
}

export const ExpensesReportsView: React.FC<ExpensesReportsViewProps> = ({
  property,
  onOpenAddExpense,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const canDeleteRecords = user?.role === 'superadmin' || user?.permissions?.canDeleteRecords !== false;
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingExpenseId, setDeletingExpenseId] = useState<number | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [sumData, expData] = await Promise.all([
        api.getSummary(property.id, period),
        api.getExpenses(property.id, period),
      ]);
      setSummary(sumData);
      setExpenses(expData);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [property.id, period]);

  const handleDeleteExpense = async (id: number, category: string) => {
    if (!confirm(`Delete this ${category} expense?`)) return;
    setDeletingExpenseId(id);
    try {
      await api.deleteExpense(id);
      showToast('Expense record deleted');
      loadData();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setDeletingExpenseId(null);
    }
  };

  const formatCurrency = (n: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(n || 0);
  };

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg font-black text-slate-900 tracking-tight">Expenses & Net Profit</h1>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Operating bills, utilities & net profit
            </p>
          </div>
          <button
            onClick={onOpenAddExpense}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-sm shadow-sm transition active:scale-95 shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Expense</span>
          </button>
        </div>

        <MonthYearPicker
          value={period}
          onChange={setPeriod}
          label="Month"
        />
      </div>

      {/* Cash Flow Summary Cards */}
      <div className="grid grid-cols-2 gap-2.5" aria-busy={loading}>
        {loading ? (
          <>
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </>
        ) : (
          <>
            <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Rent Income
              </span>
              <span className="text-lg font-black text-emerald-600 mt-1.5 block truncate">
                {formatCurrency(summary?.collectedRent || 0)}
              </span>
              <span className="text-[10px] text-slate-500 mt-0.5 block truncate">
                Expected: {formatCurrency(summary?.expectedRent || 0)}
              </span>
            </div>

            <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Operating Expenses
              </span>
              <span className="text-lg font-black text-amber-600 mt-1.5 block truncate">
                {formatCurrency(summary?.totalExpenses || 0)}
              </span>
              <span className="text-[10px] text-slate-500 mt-0.5 block">
                {expenses.length} bills recorded
              </span>
            </div>

            <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Net Profit
              </span>
              <span
                className={`text-lg font-black mt-1.5 block truncate ${
                  (summary?.netCashFlow || 0) >= 0 ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {formatCurrency(summary?.netCashFlow || 0)}
              </span>
              <span className="text-[10px] text-slate-500 mt-0.5 block">
                Rent minus costs
              </span>
            </div>

            <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                Outstanding Rent
              </span>
              <span className="text-lg font-black text-rose-600 mt-1.5 block truncate">
                {formatCurrency(summary?.outstandingRent || 0)}
              </span>
              <span className="text-[10px] text-slate-500 mt-0.5 block">
                Uncollected ({period})
              </span>
            </div>
          </>
        )}
      </div>

      {/* Category Breakdown */}
      {summary?.expenseBreakdown && summary.expenseBreakdown.length > 0 && (
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
          <h2 className="text-sm font-extrabold text-slate-900">Expense Breakdown by Category</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {summary.expenseBreakdown.map((cat) => (
              <div key={cat.category} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                <span className="text-[10px] font-bold text-slate-500 block truncate">{cat.category}</span>
                <span className="text-sm font-black text-slate-900 block mt-0.5">
                  {formatCurrency(cat.cat_total)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Expense History Cards */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden p-4 space-y-3" aria-busy={loading}>
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Recorded Expenses</h2>
            <p className="text-[11px] text-slate-500">All expenditures recorded for {period}</p>
          </div>
        </div>

        {loading ? (
          <div className="space-y-2.5">
            {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} className="p-3" />)}
          </div>
        ) : expenses.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-xs font-medium">
            No expenses recorded for this month. Tap Add to log your bills.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {expenses.map((e) => (
              <div key={e.id} className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                      {e.category}
                    </span>
                    <span className="text-[11px] text-slate-400">{e.date}</span>
                  </div>
                  <p className="text-xs font-semibold text-slate-800">{e.note}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-black text-rose-600">{formatCurrency(e.amount)}</span>
                  {canDeleteRecords && (
                    <button
                      onClick={() => handleDeleteExpense(e.id, e.category)}
                      disabled={deletingExpenseId === e.id}
                      aria-label={`Delete ${e.category} expense`}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition disabled:opacity-50"
                    >
                      {deletingExpenseId === e.id ? (
                        <InlineSpinner size={14} className="text-rose-600" />
                      ) : (
                        <Trash2 className="w-4 h-4" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
