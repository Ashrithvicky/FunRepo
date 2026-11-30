import React, { useState, useEffect } from 'react';
import { Property, Payment } from '../../types';
import { api } from '../../services/api';
import { useToast } from '../../components/Toast';
import { CardSkeleton } from '../../components/LoadingStates';
import { Plus, Search, Printer, Calendar } from 'lucide-react';

interface RentPaymentsViewProps {
  property: Property;
  onOpenRecordPayment: () => void;
  onViewReceipt: (payment: Payment) => void;
}

export const RentPaymentsView: React.FC<RentPaymentsViewProps> = ({
  property,
  onOpenRecordPayment,
  onViewReceipt,
}) => {
  const { showToast } = useToast();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const [search, setSearch] = useState('');

  const loadPayments = async () => {
    setLoading(true);
    try {
      const data = await api.getPayments(property.id, period || undefined);
      setPayments(data);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayments();
  }, [property.id, period]);

  const filtered = payments.filter((p) => {
    const q = search.toLowerCase();
    return (
      (p.tenant_name && p.tenant_name.toLowerCase().includes(q)) ||
      (p.ref && p.ref.toLowerCase().includes(q)) ||
      (p.receipt_no && p.receipt_no.toLowerCase().includes(q)) ||
      (p.method && p.method.toLowerCase().includes(q))
    );
  });

  const totalCollectedInView = filtered.reduce((s, p) => s + p.amount, 0);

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
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-black text-slate-900 tracking-tight">Rent & Payments</h1>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Receipts, partial payments & transaction refs
          </p>
        </div>
        <button
          onClick={onOpenRecordPayment}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition active:scale-95 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Record</span>
        </button>
      </div>

      {/* Period Selector & Search */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200">
          <Calendar className="w-4 h-4 text-brand-600 shrink-0" />
          <span className="text-[10px] font-bold text-slate-700 uppercase">Month:</span>
          <input
            type="month"
            className="bg-transparent text-xs font-bold text-slate-800 outline-none cursor-pointer flex-1 min-w-0"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          />
          {period && (
            <button
              onClick={() => setPeriod('')}
              className="text-[11px] font-bold text-brand-600 hover:text-brand-800 ml-1 shrink-0"
            >
              (All)
            </button>
          )}
        </div>

        <div className="relative w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search tenant, receipt, txn ref..."
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Summary Box */}
      <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-between text-xs gap-2">
        <span className="font-bold text-emerald-900">
          Collected: <strong className="text-sm font-black">{formatCurrency(totalCollectedInView)}</strong>
        </span>
        <span className="text-emerald-700 font-semibold text-[11px]">{filtered.length} Payment(s)</span>
      </div>

      {/* Payments Card List */}
      <div className="space-y-2.5" aria-busy={loading}>
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} className="p-4" />)
        ) : filtered.length === 0 ? (
          <div className="py-10 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-xs font-medium">
            No payments recorded for this period. Tap Record to log one.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filtered.map((p) => (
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
                      Room {p.room_number || '—'} · Bed {p.bed_number || '—'} · {p.period}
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
        )}
      </div>
    </div>
  );
};
