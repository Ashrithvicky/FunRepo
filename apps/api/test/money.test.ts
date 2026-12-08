import { describe, expect, it } from 'vitest';
import { addRupees, paiseToRupees, parseRupeesInput, roundRupees, rupeesToPaise, subtractRupees } from '../money.ts';

describe('money helpers', () => {
  it('converts without float artifacts', () => {
    expect(addRupees(0.1, 0.2)).toBe(0.3);
    expect(subtractRupees(3500.1, 0.1)).toBe(3500);
    expect(rupeesToPaise(19.99)).toBe(1999);
    expect(paiseToRupees(1999)).toBe(19.99);
  });

  it('rounds half paise away from zero', () => {
    expect(rupeesToPaise(1.005)).toBe(101);
    expect(roundRupees(2.675)).toBe(2.68);
    expect(rupeesToPaise(-1.005)).toBe(-101);
  });

  it('rejects non-finite values', () => {
    expect(() => rupeesToPaise(Number.NaN)).toThrow();
    expect(() => rupeesToPaise(Infinity)).toThrow();
  });

  it('parses user input strictly', () => {
    expect(parseRupeesInput('1200.50')).toBe(1200.5);
    expect(parseRupeesInput(' 99 ')).toBe(99);
    expect(parseRupeesInput(10.25)).toBe(10.25);
    expect(parseRupeesInput('10.255')).toBeNull();
    expect(parseRupeesInput(10.255)).toBeNull();
    expect(parseRupeesInput(-1)).toBeNull();
    expect(parseRupeesInput('abc')).toBeNull();
    expect(parseRupeesInput('1e3')).toBeNull();
    expect(parseRupeesInput(null)).toBeNull();
    expect(parseRupeesInput(Number.NaN)).toBeNull();
  });
});
