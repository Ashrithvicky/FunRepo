let override: (() => Date) | null = null;

export function setClock(fn: (() => Date) | null): void {
  override = fn;
}

export function now(): Date {
  return override ? override() : new Date();
}

export function nowIso(): string {
  return now().toISOString();
}

export function today(): string {
  return nowIso().slice(0, 10);
}

export function currentPeriod(): string {
  return nowIso().slice(0, 7);
}
