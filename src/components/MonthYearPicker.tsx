import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface MonthYearPickerProps {
  value: string; // 'YYYY-MM' or '' (when allowAll is true)
  onChange: (value: string) => void;
  label?: string;
  allowAll?: boolean;
  allLabel?: string;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function getCurrentMonthValue(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function parsePeriod(period: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(period);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

function formatPeriodDisplay(period: string, allLabel: string): string {
  const parsed = parsePeriod(period);
  if (!parsed) return allLabel;
  return `${FULL_MONTHS[parsed.month - 1]} ${parsed.year}`;
}

export const MonthYearPicker: React.FC<MonthYearPickerProps> = ({
  value,
  onChange,
  label = 'Month',
  allowAll = false,
  allLabel = 'All Months',
}) => {
  const currentMonth = getCurrentMonthValue();
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => parsePeriod(value)?.year ?? new Date().getFullYear());

  useEffect(() => {
    if (!open) return;
    setViewYear(parsePeriod(value)?.year ?? new Date().getFullYear());
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const selectMonth = (monthIndex: number) => {
    const formatted = `${viewYear}-${String(monthIndex + 1).padStart(2, '0')}`;
    onChange(formatted);
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-2 bg-white px-3.5 py-2.5 rounded-xl border border-slate-200 hover:border-slate-300 shadow-sm transition active:scale-[0.99] text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Calendar className="w-4 h-4 text-brand-600 shrink-0" />
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider shrink-0">
            {label}:
          </span>
          <span className="text-xs font-bold text-slate-900 truncate">
            {formatPeriodDisplay(value, allLabel)}
          </span>
        </div>
        <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open &&
        createPortal(
          <div
            className="fixed inset-0 bg-slate-900/55 z-[80] flex items-center justify-center p-4"
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Select Month and Year"
              className="bg-white rounded-2xl w-full max-w-xs border border-slate-200 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-brand-600" />
                  <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                    Select Month & Year
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 transition"
                  aria-label="Close calendar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3.5">
                {/* Year Switcher */}
                <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => setViewYear((y) => y - 1)}
                    className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:shadow-sm transition active:scale-95"
                    aria-label="Previous year"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-sm font-black text-slate-900 tracking-wide">
                    {viewYear}
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewYear((y) => y + 1)}
                    className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:shadow-sm transition active:scale-95"
                    aria-label="Next year"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* 12-Month Calendar Grid */}
                <div className="grid grid-cols-3 gap-2">
                  {SHORT_MONTHS.map((shortName, idx) => {
                    const candidate = `${viewYear}-${String(idx + 1).padStart(2, '0')}`;
                    const isSelected = value === candidate;
                    const isCurrent = currentMonth === candidate;
                    return (
                      <button
                        key={shortName}
                        type="button"
                        onClick={() => selectMonth(idx)}
                        className={`py-2.5 rounded-xl text-xs transition active:scale-95 ${
                          isSelected
                            ? 'bg-brand-600 text-white font-bold shadow-sm'
                            : isCurrent
                            ? 'bg-brand-50 text-brand-700 font-bold border border-brand-200'
                            : 'bg-slate-50 text-slate-700 font-semibold border border-slate-200/70 hover:bg-slate-100'
                        }`}
                      >
                        {shortName}
                      </button>
                    );
                  })}
                </div>

                {/* Quick Actions */}
                <div className="flex items-center gap-2 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      onChange(currentMonth);
                      setOpen(false);
                    }}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold transition active:scale-95 ${
                      value === currentMonth
                        ? 'bg-brand-50 text-brand-700 border border-brand-200'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    This Month
                  </button>
                  {allowAll && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange('');
                        setOpen(false);
                      }}
                      className={`flex-1 py-2 rounded-xl text-xs font-bold transition active:scale-95 ${
                        value === ''
                          ? 'bg-brand-600 text-white shadow-sm'
                          : 'bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200'
                      }`}
                    >
                      {allLabel}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
