import { dehydrate, hydrate, type QueryClient } from '@tanstack/react-query';

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys(): Promise<readonly string[]>;
}

const PREFIX = 'staydesk_cache_v1_';
const MAX_BYTES = 1_500_000;
export const MAX_CACHE_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const cacheKey = (userId: number) => `${PREFIX}${userId}`;

/** Saves successful queries for one account. Returns false when the snapshot is too large to keep. */
export async function saveCache(store: KeyValueStore, client: QueryClient, userId: number, nowMs = Date.now()): Promise<boolean> {
  const payload = JSON.stringify({ userId, savedAt: nowMs, state: dehydrate(client) });
  if (payload.length > MAX_BYTES) return false;
  await store.setItem(cacheKey(userId), payload);
  return true;
}

/** Restores a snapshot only if it belongs to this account and is recent enough. */
export async function restoreCache(store: KeyValueStore, client: QueryClient, userId: number, nowMs = Date.now()): Promise<boolean> {
  const raw = await store.getItem(cacheKey(userId));
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as { userId?: number; savedAt?: number; state?: Parameters<typeof hydrate>[1] };
    if (parsed.userId !== userId || typeof parsed.savedAt !== 'number' || nowMs - parsed.savedAt > MAX_CACHE_AGE_MS || !parsed.state) {
      await store.removeItem(cacheKey(userId));
      return false;
    }
    hydrate(client, parsed.state);
    return true;
  } catch {
    await store.removeItem(cacheKey(userId));
    return false;
  }
}

/** Removes every account's snapshot; called on sign-out so nothing stays on the device. */
export async function clearAllCaches(store: KeyValueStore): Promise<void> {
  const keys = (await store.getAllKeys()).filter((key) => key.startsWith(PREFIX));
  await Promise.all(keys.map((key) => store.removeItem(key)));
}
