import { describe, expect, it } from 'vitest';
import { formatDate, formatMoney, formatPeriod, isIsoDate, parseAmount, shiftPeriod } from './format';

describe('mobile format helpers', () => {
  it('formats rupees in the Indian grouping', () => {
    expect(formatMoney(1234567)).toContain('12,34,567');
    expect(formatMoney(undefined)).toContain('0');
  });

  it('formats dates and periods without timezone shifts', () => {
    expect(formatDate('2026-01-05')).toBe('5 Jan 2026');
    expect(formatDate('2026-12-31T23:30:00.000Z')).toBe('31 Dec 2026');
    expect(formatDate(null)).toBe('-');
    expect(formatPeriod('2026-12')).toBe('Dec 2026');
  });

  it('shifts periods across year boundaries', () => {
    expect(shiftPeriod('2026-01', -1)).toBe('2025-12');
    expect(shiftPeriod('2026-12', 1)).toBe('2027-01');
  });

  it('validates calendar dates', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2026-02-30')).toBe(false);
    expect(isIsoDate('28/02/2026')).toBe(false);
  });

  it('parses amounts using the API money rules (positive, max 2 decimals)', () => {
    expect(parseAmount('6,500')).toBe(6500);
    expect(parseAmount('99.5')).toBe(99.5);
    expect(parseAmount('10.999')).toBeNull();
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('0', { allowZero: true })).toBe(0);
    expect(parseAmount('abc')).toBeNull();
  });
});
