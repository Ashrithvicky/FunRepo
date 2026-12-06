import React, { useState, useEffect } from 'react';
import { Property, ReminderTenant, Payment } from '../../types';
import { api } from '../../services/api';
import { useToast } from '../../components/Toast';
import { CardSkeleton } from '../../components/LoadingStates';
import { MonthYearPicker } from '../../components/MonthYearPicker';
import { RemindAllModal } from '../../components/RemindAllModal';
import { formatRentPeriod } from '../../utils/validation';
import { MessageCircle, CheckCircle2, Printer } from 'lucide-react';

interface RemindersViewProps {
  property: Property;
  onViewReceipt: (payment: Payment) => void;
}

export const RemindersView: React.FC<RemindersViewProps> = ({ property, onViewReceipt }) => {
  const { showToast } = useToast();
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [reminders, setReminders] = useState<ReminderTenant[]>([]);
  const [recentPayments, setRecentPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [showRemindAllModal, setShowRemindAllModal] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [remData, payData] = await Promise.all([
        api.getReminders(property.id, period),
        api.getPayments(property.id),
      ]);
      setReminders(remData);
      setRecentPayments(payData.slice(0, 10));
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [property.id, period]);

  const pendingReminders = reminders.filter((r) => r.balance > 0);
  const fullyPaidReminders = reminders.filter((r) => r.balance === 0);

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
        <div>
          <h1 className="text-lg font-black text-slate-900 tracking-tight">
            Reminders & Recent Receipts
          </h1>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Send WhatsApp rent reminders and reprint official receipts.
          </p>
        </div>

        <MonthYearPicker
          value={period}
          onChange={setPeriod}
          label="Billing Month"
        />
      </div>

      {/* Outstanding Rent Cards */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3" aria-busy={loading}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-slate-900">
              Outstanding Balances ({pendingReminders.length} Pending)
            </h2>
            <p className="text-[11px] text-slate-500">
              Tenants who have not cleared rent for {formatRentPeriod(period)}
            </p>
            <span className="text-[11px] font-bold text-emerald-600 mt-0.5 block">
              {fullyPaidReminders.length} Tenants Fully Paid
            </span>
          </div>
          {!loading && pendingReminders.length > 0 && (
            <button
              type="button"
              onClick={() => setShowRemindAllModal(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-[11px] shadow-sm transition active:scale-95 shrink-0 whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Remind All</span>
            </button>
          )}
        </div>

        {loading ? (
          <div className="space-y-2.5">
            {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} className="p-3.5" />)}
          </div>
        ) : pendingReminders.length === 0 ? (
          <div className="py-6 text-center rounded-2xl bg-emerald-50 border border-emerald-100 text-emerald-800 font-semibold text-xs flex items-center justify-center gap-2 px-3">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>All tenants have paid their rent for {formatRentPeriod(period)}!</span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {pendingReminders.map((t) => (
              <div key={t.id} className="p-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-xs text-slate-900 truncate">{t.name}</span>
                    <span className="text-[10px] text-slate-400 font-mono">{t.phone}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Room {t.room_number || '—'} · Bed {t.bed_number || '—'} · Paid {formatCurrency(t.paid_amount || 0)}
                  </div>
                  <div className="text-[11px] font-black text-rose-600 mt-1">
                    Due {formatCurrency(t.balance)}
                    <span className="text-slate-400 font-medium ml-1.5">
                      / {formatCurrency(t.rent)}
                    </span>
                  </div>
                </div>
                <a
                  href={t.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-[11px] shadow-sm transition shrink-0 active:scale-95"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </a>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Receipts List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3" aria-busy={loading}>
        <div>
          <h2 className="text-sm font-extrabold text-slate-900">Recent Payment Receipts</h2>
          <p className="text-[11px] text-slate-500">Quickly reprint any recently recorded rent receipt</p>
        </div>

        {loading ? (
          <div className="space-y-2.5">
            {Array.from({ length: 3 }).map((_, i) => <CardSkeleton key={i} className="p-3" />)}
          </div>
        ) : recentPayments.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-xs font-medium">
            No receipts generated yet.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentPayments.map((p) => (
              <div key={p.id} className="py-2.5 first:pt-1 last:pb-1 flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-xs text-slate-900 truncate">{p.tenant_name || 'Tenant'}</span>
                    <span className="font-mono font-bold text-[10px] text-brand-700">{p.receipt_no}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {p.period} · {p.date} · <span className="font-extrabold text-emerald-600">{formatCurrency(p.amount)}</span>
                  </div>
                </div>
                <button
                  onClick={() => onViewReceipt(p)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-brand-50 text-slate-700 hover:text-brand-700 font-bold text-[11px] shrink-0 transition"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      {showRemindAllModal && (
        <RemindAllModal
          property={property}
          period={period}
          unpaidTenants={pendingReminders}
          onClose={() => setShowRemindAllModal(false)}
        />
      )}
    </div>
  );
};
