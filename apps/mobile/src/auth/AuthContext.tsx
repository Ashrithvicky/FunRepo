import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authApi, propertiesApi } from '../lib/api';
import { clearAllCaches } from '../lib/offlineCache';
import { disablePush } from '../lib/push';
import { ApiError, clearStoredSession, loadStoredSession, setSessionExpiredHandler } from '../lib/api/client';
import { secureStorage } from '../lib/secureStorage';
import type { Property, User } from '../lib/types';

type Status = 'loading' | 'signedOut' | 'signedIn' | 'error';

interface AuthContextValue {
  status: Status;
  user: User | null;
  bootError: string | null;
  properties: Property[];
  activeProperty: Property | null;
  setActivePropertyId: (id: number) => void;
  refreshProperties: () => Promise<void>;
  updateProfile: (name: string, phone: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  signOutAll: () => Promise<void>;
  retryBoot: () => void;
}

const ACTIVE_PROPERTY_KEY = 'staydesk_active_property';
const AuthContext = createContext<AuthContextValue | null>(null);

export const useAuth = () => {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [properties, setProperties] = useState<Property[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [bootAttempt, setBootAttempt] = useState(0);

  const resetLocalState = useCallback(() => {
    setUser(null);
    setProperties([]);
    setActiveId(null);
    setBootError(null);
    setStatus('signedOut');
    queryClient.clear();
    clearAllCaches(AsyncStorage).catch(() => {});
  }, [queryClient]);

  useEffect(() => {
    setSessionExpiredHandler(resetLocalState);
    return () => setSessionExpiredHandler(null);
  }, [resetLocalState]);

  const applyProfile = useCallback(async (nextUser: User, nextProperties: Property[]) => {
    const stored = Number(await secureStorage.get(ACTIVE_PROPERTY_KEY));
    const preferred = nextProperties.find((p) => p.id === stored) ?? nextProperties.find((p) => p.status !== 'archived') ?? nextProperties[0];
    setUser(nextUser);
    setProperties(nextProperties);
    setActiveId(preferred?.id ?? null);
    setStatus('signedIn');
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setStatus('loading');
      try {
        if (!(await loadStoredSession())) {
          if (!cancelled) setStatus('signedOut');
          return;
        }
        const me = await authApi.me();
        if (!cancelled) await applyProfile(me.user, me.properties);
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.isNetwork) {
          setBootError(error.message);
          setStatus('error');
        } else {
          await clearStoredSession();
          setStatus('signedOut');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [applyProfile, bootAttempt]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const { user: signedIn } = await authApi.signIn(email.trim(), password);
      const me = await authApi.me();
      await applyProfile({ ...signedIn, ...me.user }, me.properties);
    },
    [applyProfile],
  );

  const signOut = useCallback(async () => {
    await disablePush(false).catch(() => {});
    await authApi.logout();
    resetLocalState();
  }, [resetLocalState]);

  const signOutAll = useCallback(async () => {
    await disablePush(false).catch(() => {});
    await authApi.logoutAll();
    resetLocalState();
  }, [resetLocalState]);

  const refreshProperties = useCallback(async () => {
    const list = await propertiesApi.list();
    setProperties(list);
    setActiveId((current) => (current && list.some((p) => p.id === current) ? current : (list[0]?.id ?? null)));
  }, []);

  const updateProfile = useCallback(async (name: string, phone: string) => {
    await authApi.updateProfile({ name, phone });
    setUser((current) => current ? { ...current, name, phone } : current);
    await queryClient.invalidateQueries({ queryKey: ['tenant'] });
  }, [queryClient]);

  const setActivePropertyId = useCallback((id: number) => {
    setActiveId(id);
    secureStorage.set(ACTIVE_PROPERTY_KEY, String(id)).catch(() => {});
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      bootError,
      properties,
      activeProperty: properties.find((p) => p.id === activeId) ?? null,
      setActivePropertyId,
      refreshProperties,
      updateProfile,
      signIn,
      signOut,
      signOutAll,
      retryBoot: () => setBootAttempt((n) => n + 1),
    }),
    [status, user, bootError, properties, activeId, setActivePropertyId, refreshProperties, updateProfile, signIn, signOut, signOutAll],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
