import { afterEach, describe, expect, it } from 'vitest';
import { currentPeriod, now, nowIso, setClock, today } from '../clock.ts';

describe('clock', () => {
  afterEach(() => setClock(null));

  it('drives today, currentPeriod and nowIso from the injected clock', () => {
    setClock(() => new Date('2031-02-28T23:59:30.123Z'));

    expect(nowIso()).toBe('2031-02-28T23:59:30.123Z');
    expect(today()).toBe('2031-02-28');
    expect(currentPeriod()).toBe('2031-02');
    expect(now().getTime()).toBe(Date.parse('2031-02-28T23:59:30.123Z'));
  });

  it('restores the real clock when set to null', () => {
    setClock(() => new Date('2001-01-01T00:00:00Z'));
    setClock(null);

    const before = Date.now();
    const current = now().getTime();
    const after = Date.now();

    expect(current).toBeGreaterThanOrEqual(before);
    expect(current).toBeLessThanOrEqual(after);
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(currentPeriod()).toMatch(/^\d{4}-\d{2}$/);
  });
});
