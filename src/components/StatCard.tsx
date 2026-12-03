import React from 'react';

interface StatCardProps {
  label: string;
  value: string | number;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  accentColor?: 'brand' | 'emerald' | 'amber' | 'rose' | 'purple';
  actionLabel?: string;
  onAction?: () => void;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  subtitle,
  icon: Icon,
  accentColor = 'brand',
  actionLabel,
  onAction,
}) => {
  const colorMap = {
    brand: 'bg-brand-50 text-brand-600 border-brand-200',
    emerald: 'bg-emerald-50 text-emerald-600 border-emerald-200',
    amber: 'bg-amber-50 text-amber-600 border-amber-200',
    rose: 'bg-rose-50 text-rose-600 border-rose-200',
    purple: 'bg-purple-50 text-purple-600 border-purple-200',
  };

  const panelMap = {
    brand: 'bg-brand-50/60 border-brand-100',
    emerald: 'bg-emerald-50/60 border-emerald-100',
    amber: 'bg-amber-50/60 border-amber-100',
    rose: 'bg-rose-50/60 border-rose-100',
    purple: 'bg-purple-50/60 border-purple-100',
  };

  return (
    <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
            {label}
          </span>
          <div className={`p-1.5 rounded-lg border shrink-0 ${colorMap[accentColor]}`}>
            <Icon className="w-3.5 h-3.5" />
          </div>
        </div>
        <div className={`mt-2 px-2 py-2.5 rounded-xl border text-center ${panelMap[accentColor]}`}>
          <span className="text-xl font-black text-slate-900 tracking-tight block truncate leading-none">
            {value}
          </span>
          {subtitle && (
            <p className="text-[10px] text-slate-600 mt-1.5 font-semibold leading-tight">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-2 inline-flex h-7 w-full items-center justify-center rounded-lg bg-brand-600 hover:bg-brand-700 text-[10px] font-bold text-white transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
};
