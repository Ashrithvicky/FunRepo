// Money is stored as REAL rupees for now; all JS arithmetic goes through integer paise
// so a later switch to integer-paise storage only changes this module's edges.

export function rupeesToPaise(rupees: number): number {
  if (typeof rupees !== 'number' || !Number.isFinite(rupees)) {
    throw new TypeError('Amount must be a finite number');
  }
  // Round the scaled value via its decimal string so 1.005 style inputs do not drift.
  const sign = rupees < 0 ? -1 : 1;
  return sign * Math.round(Number((Math.abs(rupees) * 100).toPrecision(15)));
}

export function paiseToRupees(paise: number): number {
  if (!Number.isFinite(paise)) throw new TypeError('Amount must be a finite number');
  return Math.round(paise) / 100;
}

export function roundRupees(rupees: number): number {
  return paiseToRupees(rupeesToPaise(rupees));
}

export function addRupees(...values: number[]): number {
  return paiseToRupees(values.reduce((total, value) => total + rupeesToPaise(value), 0));
}

export function subtractRupees(a: number, b: number): number {
  return paiseToRupees(rupeesToPaise(a) - rupeesToPaise(b));
}

const rupeeInputPattern = /^\d+(\.\d{1,2})?$/;

// Accepts a non-negative number or numeric string with at most two decimal places.
export function parseRupeesInput(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return null;
    const paise = Number((value * 100).toPrecision(15));
    return Number.isInteger(paise) ? paiseToRupees(paise) : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!rupeeInputPattern.test(trimmed)) return null;
    return roundRupees(Number(trimmed));
  }
  return null;
}
