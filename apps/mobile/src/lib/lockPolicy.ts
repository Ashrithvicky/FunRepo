export const RELOCK_AFTER_MS = 30_000;

/** True once the app has been in the background long enough that it should ask again. */
export const shouldRelock = (backgroundedAt: number | null, nowMs: number) =>
  backgroundedAt !== null && nowMs - backgroundedAt >= RELOCK_AFTER_MS;
