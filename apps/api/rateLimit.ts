export interface ThrottleOptions {
  maxAttempts: number;
  windowMs: number;
  now?: () => number;
}

export interface ThrottleState {
  blocked: boolean;
  retryAfterSeconds: number;
}

interface Entry {
  count: number;
  windowStart: number;
}

/**
 * Fixed-window attempt counter held in process memory. Suitable for the single-process
 * interim runtime; a shared store is required once the API runs on several instances.
 */
export class AttemptThrottle {
  private readonly entries = new Map<string, Entry>();
  private readonly now: () => number;
  private readonly options: ThrottleOptions;

  constructor(options: ThrottleOptions) {
    this.options = options;
    this.now = options.now ?? Date.now;
  }

  check(key: string): ThrottleState {
    const entry = this.live(key);
    if (!entry || entry.count < this.options.maxAttempts) {
      return { blocked: false, retryAfterSeconds: 0 };
    }
    const remainingMs = entry.windowStart + this.options.windowMs - this.now();
    return { blocked: true, retryAfterSeconds: Math.max(1, Math.ceil(remainingMs / 1000)) };
  }

  recordFailure(key: string): void {
    const entry = this.live(key);
    if (entry) {
      entry.count += 1;
      return;
    }
    this.prune();
    this.entries.set(key, { count: 1, windowStart: this.now() });
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  private live(key: string): Entry | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (this.now() - entry.windowStart >= this.options.windowMs) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }

  private prune(): void {
    if (this.entries.size < 5000) return;
    for (const key of [...this.entries.keys()]) this.live(key);
  }
}
