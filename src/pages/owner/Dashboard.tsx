import React, { useEffect, useState } from 'react';
import { Property, FinancialSummary, ReminderTenant, Complaint, Notice } from '../../types';
import { api } from '../../services/api';
import { StatCard } from '../../components/StatCard';
import { DashboardSkeleton } from '../../components/LoadingStates';
import { Users, BedDouble, IndianRupee, AlertCircle, Receipt, MessageCircle, UserPlus, Wrench, Megaphone } from 'lucide-react';

// Placeholder values for the check-in request dashboard card until request data is available.
const checkInRequestPreview = {
  awaitingReview: 3,
  oldestRequestAge: '2 days ago',
};

interface DashboardProps {
  property: Property;
  onNavigate: (tab: any) => void;
  onOpenAddExpense: () => void;
  onOpenAddNotice: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  property,
  onNavigate,
  onOpenAddExpense,
  onOpenAddNotice,
}) => {
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [reminders, setReminders] = useState<ReminderTenant[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);

  const currentMonth = new Date().toISOString().slice(0, 7);
  const currentMonthLabel = new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(`${currentMonth}-01T00:00:00`));

  const loadData = async () => {
    try {
      const [sumData, remData, complaintData, noticeData] = await Promise.all([
        api.getSummary(property.id, currentMonth),
        api.getReminders(property.id, currentMonth),
        api.getComplaints(property.id).catch((err) => {
          console.error('Error loading maintenance ticket summary:', err);
          return [];
        }),
        api.getNotices(property.id).catch((err) => {
          console.error('Error loading notices summary:', err);
          return [];
        }),
      ]);
      setSummary(sumData);
      setReminders(remData.filter((r) => r.balance > 0).slice(0, 5));
      setComplaints(complaintData);
      setNotices(noticeData);
    } catch (err) {
      console.error('Error loading dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadData();
  }, [property.id]);

  const formatCurrency = (n: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(n || 0);
  };

  const pendingTickets = complaints.filter((complaint) => complaint.status === 'pending').length;
  const inProgressTickets = complaints.filter((complaint) => complaint.status === 'in_progress').length;
  const openTickets = pendingTickets + inProgressTickets;

  if (loading) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="space-y-4">
      {/* Compact Banner & Right-Aligned Quick Action Buttons */}
      <div className="bg-gradient-to-r from-brand-900 via-brand-800 to-slate-900 rounded-2xl px-3.5 py-3 text-white shadow-xl flex items-center justify-between gap-2">
        <h1 className="text-sm font-extrabold tracking-tight leading-tight min-w-0">
          Property Overview
        </h1>

        {/* Quick Action Buttons */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => onNavigate('tenants')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-600 text-white font-bold text-[10px] hover:bg-brand-700 shadow-sm transition active:scale-95 whitespace-nowrap"
          >
            <UserPlus className="w-3 h-3 shrink-0" />
            <span>Check-in Requests</span>
          </button>
          <button
            onClick={onOpenAddExpense}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 hover:text-white font-bold text-[10px] hover:bg-slate-700 border border-slate-700 shadow-sm transition active:scale-95 whitespace-nowrap"
          >
            <Receipt className="w-3 h-3 shrink-0" />
            <span>Add Expense</span>
          </button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
                Occupancy Rate
              </span>
              <div className="p-1.5 rounded-lg border bg-brand-50 text-brand-600 border-brand-200 shrink-0">
                <BedDouble className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2 px-2 py-2 rounded-xl bg-brand-50/60 border border-brand-100 text-center">
              <span className="text-xl font-black text-brand-700 block">
                {summary?.occupancyRate || 0}%
              </span>
              <span className="text-[9px] font-bold text-brand-900 mt-0.5 block leading-tight">
                {summary?.occupiedBeds || 0} Occupied · {summary?.vacantBeds || 0} Vacant
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('rooms')}
            className="mt-2 inline-flex h-7 w-full items-center justify-center rounded-lg bg-brand-600 hover:bg-brand-700 text-[10px] font-bold text-white transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            View rooms
          </button>
        </div>

        <StatCard
          label="Rent Collected"
          value={formatCurrency(summary?.collectedRent || 0)}
          subtitle={`For ${currentMonthLabel}`}
          icon={IndianRupee}
          accentColor="emerald"
          actionLabel="View payments"
          onAction={() => onNavigate('rent')}
        />

        <StatCard
          label="Rent Outstanding"
          value={formatCurrency(summary?.outstandingRent || 0)}
          subtitle={`${reminders.length} tenant(s) with dues`}
          icon={AlertCircle}
          accentColor={summary?.outstandingRent ? 'amber' : 'emerald'}
          actionLabel="Send reminders"
          onAction={() => onNavigate('reminders')}
        />

        <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
                Maintenance Tickets
              </span>
              <div className="p-1.5 rounded-lg border bg-brand-50 text-brand-600 border-brand-200 shrink-0">
                <Wrench className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              <div className="flex h-14 flex-col items-center justify-center rounded-xl border border-brand-100 bg-brand-50 px-1 text-center">
                <span className="text-lg font-black leading-none text-brand-700">{openTickets}</span>
                <span className="mt-1 text-[8px] font-extrabold uppercase tracking-wide leading-[1.1] text-brand-700">
                  Open
                </span>
              </div>
              <div className="flex h-14 flex-col items-center justify-center rounded-xl border border-amber-100 bg-amber-50 px-1 text-center">
                <span className="text-lg font-black leading-none text-amber-700">{pendingTickets}</span>
                <span className="mt-1 text-[8px] font-extrabold uppercase tracking-wide leading-[1.1] text-amber-700">
                  Pending
                </span>
              </div>
              <div className="flex h-14 flex-col items-center justify-center rounded-xl border border-blue-100 bg-blue-50 px-1 text-center">
                <span className="text-lg font-black leading-none text-blue-700">{inProgressTickets}</span>
                <span className="mt-1 text-[8px] font-extrabold uppercase tracking-wide leading-[1.1] text-blue-700">
                  In Progress
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('complaints')}
            className="mt-2 inline-flex h-7 w-full items-center justify-center rounded-lg bg-brand-600 hover:bg-brand-700 text-[10px] font-bold text-white transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            View tickets
          </button>
        </div>
      </div>

      {/* Progress & Check-in Section */}
      <div className="grid grid-cols-1 gap-4">
        {/* Collection & Cash Flow Health Card */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Monthly Rent Collection Progress
              </h2>
              <p className="text-[11px] text-slate-500">Selected period: {currentMonthLabel}</p>
            </div>
            <button
              onClick={() => onNavigate('rent')}
              className="inline-flex items-center justify-center rounded-lg bg-brand-600 hover:bg-brand-700 px-3 py-1.5 text-[11px] font-bold text-white transition active:scale-95 shrink-0"
            >
              View All
            </button>
          </div>

          {/* Progress Bar */}
          <div>
            <div className="flex justify-between text-[11px] font-bold text-slate-700 mb-1.5">
              <span>
                Collected: <strong className="text-emerald-600">{formatCurrency(summary?.collectedRent || 0)}</strong>
              </span>
              <span>
                Expected: <strong>{formatCurrency(summary?.expectedRent || 0)}</strong>
              </span>
            </div>
            <div className="h-3 bg-slate-100 rounded-full overflow-hidden flex border border-slate-200">
              <div
                className="bg-emerald-500 transition-all duration-500 rounded-full"
                style={{
                  width: `${
                    summary?.expectedRent
                      ? Math.min(100, Math.round((summary.collectedRent / summary.expectedRent) * 100))
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>

          {/* Key Stat Blocks */}
          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-100 text-center">
              <span className="text-[9px] font-bold text-emerald-800 uppercase block leading-tight">
                Received
              </span>
              <span className="text-xs font-black text-emerald-700 block mt-1 truncate">
                {formatCurrency(summary?.collectedRent || 0)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-100 text-center">
              <span className="text-[9px] font-bold text-amber-800 uppercase block leading-tight">
                Pending
              </span>
              <span className="text-xs font-black text-amber-700 block mt-1 truncate">
                {formatCurrency(summary?.outstandingRent || 0)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <span className="text-[9px] font-bold text-slate-600 uppercase block leading-tight">
                Deposits
              </span>
              <span className="text-xs font-black text-slate-800 block mt-1 truncate">
                {formatCurrency(summary?.totalDeposits || 0)}
              </span>
            </div>
          </div>
        </div>

        {/* Compact 2-Card Row: Check-in Requests & Publish Notices */}
        <div className="grid grid-cols-2 gap-2.5">
          {/* Tenant Check-in Requests Card */}
          <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
                  Check-in Requests
                </span>
                <div className="p-1.5 rounded-lg border bg-brand-50 text-brand-600 border-brand-200 shrink-0">
                  <UserPlus className="w-3.5 h-3.5" />
                </div>
              </div>

              <div className="mt-2 px-2 py-2 rounded-xl bg-brand-50/60 border border-brand-100 text-center">
                <span className="text-xl font-black text-brand-700 leading-none block">
                  {checkInRequestPreview.awaitingReview}
                </span>
                <span className="text-[9px] font-bold text-brand-900 mt-1 block leading-tight">
                  Pending Review
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('tenants')}
              className="mt-2 inline-flex h-7 w-full items-center justify-center gap-1 rounded-lg bg-brand-600 hover:bg-brand-700 text-[10px] font-bold text-white transition active:scale-95"
            >
              View requests
            </button>
          </div>

          {/* Publish Notices Quick Access Card */}
          <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
                  Publish Notice
                </span>
                <div className="p-1.5 rounded-lg border bg-brand-50 text-brand-600 border-brand-200 shrink-0">
                  <Megaphone className="w-3.5 h-3.5" />
                </div>
              </div>

              <div className="mt-2 px-2 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-center">
                <span className="text-xs font-extrabold text-slate-900 truncate block leading-tight">
                  {property.name}
                </span>
                <span className="text-[9px] font-semibold text-slate-500 mt-1 block leading-tight">
                  {notices.length} active notice{notices.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenAddNotice}
              className="mt-2 inline-flex h-7 w-full items-center justify-center gap-1 rounded-lg bg-brand-600 hover:bg-brand-700 text-[10px] font-bold text-white transition active:scale-95"
            >
              Post announcement
            </button>
          </div>
        </div>
      </div>

      {/* Outstanding Rent Attention Cards */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Rent Requiring Attention</h2>
            <p className="text-[11px] text-slate-500">
              Tenants with unpaid or partial balances this month
            </p>
          </div>
          <button
            onClick={() => onNavigate('reminders')}
            className="inline-flex items-center justify-center rounded-lg bg-brand-600 hover:bg-brand-700 px-3 py-1.5 text-[11px] font-bold text-white transition active:scale-95 shrink-0"
          >
            Reminders Hub
          </button>
        </div>

        {reminders.length === 0 ? (
          <div className="py-6 text-center text-slate-400 text-xs font-medium">
            🎉 All active tenants have cleared their rent for this month!
          </div>
        ) : (
          <div className="space-y-2.5">
            {reminders.map((t) => (
              <div
                key={t.id}
                className="p-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-xs text-slate-900 truncate">{t.name}</span>
                    <span className="text-[10px] text-slate-400 font-mono">{t.phone}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Room {t.room_number || '—'} · Bed {t.bed_number || '—'} · Rent {formatCurrency(t.rent)}
                  </div>
                  <div className="text-[11px] font-extrabold text-rose-600 mt-1">
                    Due: {formatCurrency(t.balance)}
                    <span className="text-emerald-600 font-semibold ml-1.5">
                      (Paid {formatCurrency(t.paid_amount || 0)})
                    </span>
                  </div>
                </div>
                <a
                  href={t.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-[11px] border border-emerald-200 transition shrink-0 active:scale-95"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Remind</span>
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
