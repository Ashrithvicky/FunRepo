import React from 'react';

interface StatCardProps {
  label: string;
  value: string | number;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  accentColor?: 'brand' | 'emerald' | 'amber' | 'rose' | 'purple';
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  subtitle,
  icon: Icon,
  accentColor = 'brand',
}) => {
  const colorMap = {
    brand: 'bg-brand-50 text-brand-600 border-brand-200',
    emerald: 'bg-emerald-50 text-emerald-600 border-emerald-200',
    amber: 'bg-amber-50 text-amber-600 border-amber-200',
    rose: 'bg-rose-50 text-rose-600 border-rose-200',
    purple: 'bg-purple-50 text-purple-600 border-purple-200',
  };

  return (
    <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-sm flex flex-col justify-between">
      <div className="flex items-start justify-between gap-1.5">
        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
          {label}
        </span>
        <div className={`p-1.5 rounded-lg border shrink-0 ${colorMap[accentColor]}`}>
          <Icon className="w-3.5 h-3.5" />
        </div>
      </div>
      <div className="mt-2">
        <span className="text-lg font-black text-slate-900 tracking-tight block truncate">
          {value}
        </span>
        {subtitle && (
          <p className="text-[10px] text-slate-500 mt-0.5 font-medium leading-tight">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
};
