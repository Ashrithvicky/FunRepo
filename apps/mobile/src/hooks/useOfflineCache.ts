import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { restoreCache, saveCache } from '../lib/offlineCache';

const SAVE_DELAY_MS = 3000;

/** Restores the signed-in account's saved data, then keeps the snapshot up to date. */
export function useOfflineCache(userId: number | undefined) {
  const queryClient = useQueryClient();
  const restored = useRef<number | null>(null);

  useEffect(() => {
    if (userId === undefined) {
      restored.current = null;
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = queryClient.getQueryCache().subscribe(() => {
      if (restored.current !== userId) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        saveCache(AsyncStorage, queryClient, userId).catch(() => {});
      }, SAVE_DELAY_MS);
    });
    restoreCache(AsyncStorage, queryClient, userId)
      .catch(() => false)
      .finally(() => {
        if (!cancelled) restored.current = userId;
      });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [queryClient, userId]);
}
