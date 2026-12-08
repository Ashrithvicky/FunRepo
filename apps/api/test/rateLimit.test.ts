import { afterEach, describe, expect, it, vi } from 'vitest';
import { AttemptThrottle } from '../rateLimit.ts';

describe('AttemptThrottle', () => {
  afterEach(() => vi.restoreAllMocks());

  it('blocks a key after the maximum failures until the window expires', () => {
    let now = 1_000;
    const throttle = new AttemptThrottle({ maxAttempts: 3, windowMs: 60_000, now: () => now });

    for (let i = 0; i < 2; i++) throttle.recordFailure('a');
    expect(throttle.check('a').blocked).toBe(false);

    throttle.recordFailure('a');
    expect(throttle.check('a')).toEqual({ blocked: true, retryAfterSeconds: 60 });

    now += 59_500;
    expect(throttle.check('a')).toEqual({ blocked: true, retryAfterSeconds: 1 });

    now += 600;
    expect(throttle.check('a').blocked).toBe(false);
  });

  it('tracks keys independently and clears a key on reset', () => {
    const throttle = new AttemptThrottle({ maxAttempts: 1, windowMs: 60_000, now: () => 0 });

    throttle.recordFailure('a');
    expect(throttle.check('a').blocked).toBe(true);
    expect(throttle.check('b').blocked).toBe(false);

    throttle.reset('a');
    expect(throttle.check('a').blocked).toBe(false);
  });
});
