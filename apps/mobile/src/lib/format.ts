const rupee = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const rupeeWhole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export const formatMoney = (value: number | null | undefined) => {
  const amount = Number(value ?? 0);
  return Number.isInteger(amount) ? rupeeWhole.format(amount) : rupee.format(amount);
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `2026-01-15` or an ISO timestamp -> `15 Jan 2026`. Date-only parts are never shifted by timezone. */
export const formatDate = (value?: string | null) => {
  if (!value) return '-';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  return `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}`;
};

/** `2026-01` -> `Jan 2026`. */
export const formatPeriod = (period?: string | null) => {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(period ?? '');
  return match ? `${MONTHS[Number(match[2]) - 1]} ${match[1]}` : (period ?? '-');
};

const pad = (n: number) => String(n).padStart(2, '0');

export const toIsoDate = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const todayIso = () => toIsoDate(new Date());
export const toPeriod = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
export const currentPeriod = () => toPeriod(new Date());

export const shiftPeriod = (period: string, delta: number) => {
  const [year, month] = period.split('-').map(Number);
  return toPeriod(new Date(year, month - 1 + delta, 1));
};

export const isIsoDate = (value: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [y, m, d] = match.slice(1).map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
};

/** Parses a user-typed amount; returns null when not a positive/valid number with <= 2 decimals. */
export const parseAmount = (value: string, { allowZero = false } = {}) => {
  const trimmed = value.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const amount = Number(trimmed);
  return amount > 0 || (allowZero && amount === 0) ? amount : null;
};

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

export const humanize = (value: string) => value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
