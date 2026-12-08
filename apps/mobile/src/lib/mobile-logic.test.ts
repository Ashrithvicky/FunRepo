import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { detectLocale, translate } from '../i18n/translate';
import { RELOCK_AFTER_MS, shouldRelock } from './lockPolicy';
import { safeNotificationPath } from './notificationPath';
import { MAX_CACHE_AGE_MS, cacheKey, clearAllCaches, restoreCache, saveCache, type KeyValueStore } from './offlineCache';

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => void data.set(key, value),
    removeItem: async (key) => void data.delete(key),
    getAllKeys: async () => [...data.keys()],
  };
}

const clientWith = (key: string, value: unknown) => {
  const client = new QueryClient();
  client.setQueryData([key], value);
  return client;
};

describe('offline cache', () => {
  it('restores saved data only for the same account', async () => {
    const store = memoryStore();
    expect(await saveCache(store, clientWith('tenants', [{ id: 1 }]), 7)).toBe(true);

    const same = new QueryClient();
    expect(await restoreCache(store, same, 7)).toBe(true);
    expect(same.getQueryData(['tenants'])).toEqual([{ id: 1 }]);

    const other = new QueryClient();
    expect(await restoreCache(store, other, 8)).toBe(false);
    expect(other.getQueryData(['tenants'])).toBeUndefined();
  });

  it('drops stale or corrupt snapshots', async () => {
    const store = memoryStore();
    await saveCache(store, clientWith('x', 1), 7, 1_000);
    expect(await restoreCache(store, new QueryClient(), 7, 1_000 + MAX_CACHE_AGE_MS + 1)).toBe(false);
    expect(store.data.has(cacheKey(7))).toBe(false);

    store.data.set(cacheKey(7), '{not json');
    expect(await restoreCache(store, new QueryClient(), 7)).toBe(false);
    expect(store.data.has(cacheKey(7))).toBe(false);
  });

  it('refuses oversized snapshots and clears every account on sign-out', async () => {
    const store = memoryStore();
    expect(await saveCache(store, clientWith('big', 'x'.repeat(1_600_000)), 7)).toBe(false);
    await saveCache(store, clientWith('a', 1), 1);
    await saveCache(store, clientWith('b', 2), 2);
    store.data.set('unrelated', 'keep');
    await clearAllCaches(store);
    expect([...store.data.keys()]).toEqual(['unrelated']);
  });

  it('does not save queries that failed', async () => {
    const store = memoryStore();
    const client = new QueryClient();
    await client.fetchQuery({ queryKey: ['bad'], queryFn: () => Promise.reject(new Error('offline')), retry: false }).catch(() => {});
    await saveCache(store, client, 3);
    const restored = new QueryClient();
    await restoreCache(store, restored, 3);
    expect(restored.getQueryData(['bad'])).toBeUndefined();
  });
});

describe('translations', () => {
  it('detects Hindi devices and falls back to English text', () => {
    expect(detectLocale('hi-IN')).toBe('hi');
    expect(detectLocale('en-IN')).toBe('en');
    expect(detectLocale(undefined)).toBe('en');
    expect(translate('hi', 'tab.rent')).toBe('किराया');
    expect(translate('en', 'tab.rent')).toBe('Rent');
  });
});

describe('app lock policy', () => {
  it('relocks only after the threshold in the background', () => {
    expect(shouldRelock(null, 99_999)).toBe(false);
    expect(shouldRelock(1_000, 1_000 + RELOCK_AFTER_MS - 1)).toBe(false);
    expect(shouldRelock(1_000, 1_000 + RELOCK_AFTER_MS)).toBe(true);
  });
});

describe('notification deep links', () => {
  it('accepts in-app paths only', () => {
    expect(safeNotificationPath({ path: '/payments' })).toBe('/payments');
    for (const bad of [{ path: 'https://evil.example' }, { path: '//evil.example/x' }, { path: '/a?b=1' }, { path: 5 }, null, 'x']) {
      expect(safeNotificationPath(bad)).toBeNull();
    }
  });
});
