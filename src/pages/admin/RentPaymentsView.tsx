import React, { useState, useEffect } from 'react';
import { Property, Payment, ReminderTenant } from '../../types';
import { api } from '../../services/api';
import { useToast } from '../../components/Toast';
import { CardSkeleton } from '../../components/LoadingStates';
import { MonthYearPicker } from '../../components/MonthYearPicker';
import { RemindAllModal } from '../../components/RemindAllModal';
import { formatRentPeriod } from '../../utils/validation';
import { Search, Printer, MessageCircle, CheckCircle2 } from 'lucide-react';

interface RentPaymentsViewProps {
  property: Property;
  onViewReceipt: (payment: Payment) => void;
}

export const RentPaymentsView: React.FC<RentPaymentsViewProps> = ({
  property,
  onViewReceipt,
}) => {
  const { showToast } = useToast();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [unpaidTenants, setUnpaidTenants] = useState<ReminderTenant[]>([]);
  const [loading, setLoading] = useState(true);
  const currentMonth = (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  })();
  const [period, setPeriod] = useState(currentMonth);
  const [rentFilter, setRentFilter] = useState<'paid' | 'unpaid' | 'pending'>('paid');
  const [search, setSearch] = useState('');
  const [showRemindAllModal, setShowRemindAllModal] = useState(false);
  const [reviewingId, setReviewingId] = useState<number | null>(null);

  const unpaidPeriod = period || currentMonth;

  const reviewPayment = async (payment: Payment, decision: 'approve' | 'reject') => {
    let note: string | undefined;
    if (decision === 'reject') {
      const reason = window.prompt('Reason for rejecting this payment (shown to the tenant, optional):');
      if (reason === null) return;
      note = reason;
    }
    setReviewingId(payment.id);
    try {
      const result = await api.reviewPayment(payment.id, decision, note);
      showToast(result.message);
      await loadPayments();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setReviewingId(null);
    }
  };

  const loadPayments = async () => {
    setLoading(true);
    try {
      const [payData, remData] = await Promise.all([
        api.getPayments(property.id, period || undefined),
        api.getReminders(property.id, unpaidPeriod),
      ]);
      setPayments(payData);
      setUnpaidTenants(remData.filter((r) => r.balance > 0));
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayments();
  }, [property.id, period]);

  const q = search.trim().toLowerCase();

  const matchesSearch = (p: Payment) => {
    if (!q) return true;
    return (
      (p.tenant_name && p.tenant_name.toLowerCase().includes(q)) ||
      (p.ref && p.ref.toLowerCase().includes(q)) ||
      (p.receipt_no && p.receipt_no.toLowerCase().includes(q)) ||
      (p.method && p.method.toLowerCase().includes(q)) ||
      (p.room_number && String(p.room_number).toLowerCase().includes(q))
    );
  };

  const filteredPaid = payments
    .filter((p) => p.status !== 'pending' && p.status !== 'rejected')
    .filter(matchesSearch);
  const filteredPending = payments.filter((p) => p.status === 'pending').filter(matchesSearch);

  const filteredUnpaid = unpaidTenants.filter((t) => {
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      (t.phone && t.phone.toLowerCase().includes(q)) ||
      (t.room_number && String(t.room_number).toLowerCase().includes(q)) ||
      (t.bed_number && String(t.bed_number).toLowerCase().includes(q))
    );
  });

  const totalCollectedInView = filteredPaid.reduce((s, p) => s + p.amount, 0);
  const totalUnpaidInView = filteredUnpaid.reduce((s, t) => s + t.balance, 0);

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
      <div className="min-w-0">
        <h1 className="text-lg font-black text-slate-900 tracking-tight">Rent & Payments</h1>
        <p className="text-[11px] text-slate-500 mt-0.5">
          Receipts, partial payments, unpaid dues & transaction refs
        </p>
      </div>

      {/* Period Selector, Paid/Unpaid Filter & Search */}
      <div className="flex flex-col gap-2.5">
        <MonthYearPicker
          value={period}
          onChange={setPeriod}
          label="Month"
          allowAll
          allLabel="All Months"
        />

        {/* Rent Paid | Rent Unpaid Filter */}
        <div
          className="flex items-center p-1 bg-slate-200/70 rounded-xl w-full"
          role="tablist"
          aria-label="Rent payment status"
        >
          <button
            type="button"
            role="tab"
            aria-selected={rentFilter === 'paid'}
            onClick={() => setRentFilter('paid')}
            className={`flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition ${
              rentFilter === 'paid'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Rent Paid ({filteredPaid.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rentFilter === 'unpaid'}
            onClick={() => setRentFilter('unpaid')}
            className={`flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition ${
              rentFilter === 'unpaid'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Rent Unpaid ({filteredUnpaid.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rentFilter === 'pending'}
            onClick={() => setRentFilter('pending')}
            className={`flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition ${
              rentFilter === 'pending'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            To Verify ({filteredPending.length})
          </button>
        </div>

        <div className="relative w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder={
              rentFilter === 'unpaid'
                ? 'Search unpaid tenant, room, phone...'
                : 'Search tenant, receipt, txn ref...'
            }
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Summary Box */}
      {rentFilter === 'paid' ? (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-between text-xs gap-2">
          <span className="font-bold text-emerald-900">
            Collected: <strong className="text-sm font-black">{formatCurrency(totalCollectedInView)}</strong>
          </span>
          <span className="text-emerald-700 font-semibold text-[11px]">{filteredPaid.length} Payment(s)</span>
        </div>
      ) : rentFilter === 'pending' ? (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200/80 text-xs font-semibold text-amber-900">
          {filteredPending.length} tenant payment(s) waiting for verification. Approving issues a receipt and counts the amount toward rent.
        </div>
      ) : (
        <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200/80 flex items-center justify-between text-xs gap-2">
          <div className="min-w-0">
            <span className="font-bold text-amber-900 block">
              Unpaid ({formatRentPeriod(unpaidPeriod, 'long')}):{' '}
              <strong className="text-sm font-black text-rose-600">{formatCurrency(totalUnpaidInView)}</strong>
            </span>
            <span className="text-amber-800 font-semibold text-[11px]">{filteredUnpaid.length} Tenant(s)</span>
          </div>
          {filteredUnpaid.length > 0 && (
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
      )}

      {/* List View */}
      <div className="space-y-2.5" aria-busy={loading}>
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} className="p-4" />)
        ) : rentFilter === 'pending' ? (
          filteredPending.length === 0 ? (
            <div className="py-10 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-xs font-medium">
              No tenant payments are waiting for verification.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredPending.map((p) => (
                <div key={p.id} className="bg-white rounded-2xl border border-amber-200 shadow-sm p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-xs text-slate-900 truncate block">{p.tenant_name || 'Tenant'}</span>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Room {p.room_number || '—'} · Bed {p.bed_number || '—'} · {formatRentPeriod(p.period, 'long')}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {p.method} · {p.date} · <span className="font-mono">#{p.ref}</span>
                      </div>
                    </div>
                    <span className="font-black text-sm text-amber-600 shrink-0">{formatCurrency(p.amount)}</span>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-slate-100">
                    <button
                      type="button"
                      disabled={reviewingId === p.id}
                      onClick={() => reviewPayment(p, 'reject')}
                      className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 disabled:opacity-60"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={reviewingId === p.id}
                      onClick={() => reviewPayment(p, 'approve')}
                      className="px-3 py-1.5 rounded-lg text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60"
                    >
                      Approve
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : rentFilter === 'paid' ? (
          filteredPaid.length === 0 ? (
            <div className="py-10 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-xs font-medium">
              No payments recorded for this period.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredPaid.map((p) => (
                <div key={p.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-xs text-slate-900 truncate">{p.tenant_name || 'Tenant'}</span>
                        <span className="font-mono font-bold text-[10px] text-brand-700 bg-brand-50 px-1.5 py-0.5 rounded">
                          {p.receipt_no}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Room {p.room_number || '—'} · Bed {p.bed_number || '—'} · {formatRentPeriod(p.period, 'long')}
                      </div>
                    </div>
                    <span className="font-black text-sm text-emerald-600 shrink-0">{formatCurrency(p.amount)}</span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-100 gap-2">
                    <div className="flex items-center gap-1.5 text-slate-500 flex-wrap min-w-0">
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px] border border-slate-200">
                        {p.method}
                      </span>
                      <span>{p.date}</span>
                      {p.ref && (
                        <span className="font-mono text-[10px] text-slate-400 truncate max-w-[120px]">
                          #{p.ref}
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => onViewReceipt(p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-50 text-brand-700 font-bold text-[11px] transition active:scale-95 shrink-0"
                    >
                      <Printer className="w-3 h-3" />
                      <span>Receipt</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        ) : filteredUnpaid.length === 0 ? (
          <div className="py-8 text-center bg-emerald-50 rounded-2xl border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-center gap-2 px-3">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>No unpaid rent dues for {formatRentPeriod(unpaidPeriod, 'long')}.</span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredUnpaid.map((t) => {
              const isPartial = (t.paid_amount || 0) > 0;
              return (
                <div key={t.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-xs text-slate-900 truncate">{t.name}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase border ${
                            isPartial
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {isPartial ? 'Partial' : 'Unpaid'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Room {t.room_number || '—'} · Bed {t.bed_number || '—'} · {t.phone}
                      </div>
                    </div>
                    <span className="font-black text-sm text-rose-600 shrink-0">
                      Due {formatCurrency(t.balance)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-100 gap-2">
                    <div className="flex items-center gap-2 text-slate-500 flex-wrap min-w-0">
                      <span>
                        Rent: <strong className="text-slate-700">{formatCurrency(t.rent)}</strong>
                      </span>
                      <span>
                        Paid: <strong className="text-emerald-600">{formatCurrency(t.paid_amount || 0)}</strong>
                      </span>
                    </div>
                    <a
                      href={t.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white font-bold text-[11px] shadow-xs transition active:scale-95 shrink-0"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>Remind</span>
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {showRemindAllModal && (
        <RemindAllModal
          property={property}
          period={unpaidPeriod}
          unpaidTenants={filteredUnpaid}
          onClose={() => setShowRemindAllModal(false)}
        />
      )}
    </div>
  );
};
