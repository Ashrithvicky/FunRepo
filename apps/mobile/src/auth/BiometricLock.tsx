import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { Button, Txt } from '../components/ui';
import { useT } from '../i18n';
import { shouldRelock } from '../lib/lockPolicy';
import { secureStorage } from '../lib/secureStorage';
import { colors, spacing } from '../theme';

const PREF_KEY = 'staydesk_biometric_lock';

interface BiometricValue {
  available: boolean;
  enabled: boolean;
  setEnabled: (enabled: boolean) => Promise<boolean>;
}

const BiometricContext = createContext<BiometricValue>({ available: false, enabled: false, setEnabled: async () => false });
export const useBiometric = () => useContext(BiometricContext);

const authenticate = (promptMessage: string) =>
  LocalAuthentication.authenticateAsync({ promptMessage, cancelLabel: 'Cancel', disableDeviceFallback: false });

/** Locks the app behind device biometrics (or screen lock) after launch and after a short time in the background. */
export function BiometricLock({ active, children }: { active: boolean; children: React.ReactNode }) {
  const t = useT();
  const [available, setAvailable] = useState(false);
  const [enabled, setEnabledState] = useState(false);
  const [locked, setLocked] = useState(false);
  const [ready, setReady] = useState(Platform.OS === 'web');
  const backgroundedAt = useRef<number | null>(null);
  const prompting = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    (async () => {
      const [hardware, enrolled, stored] = await Promise.all([
        LocalAuthentication.hasHardwareAsync(),
        LocalAuthentication.isEnrolledAsync(),
        secureStorage.get(PREF_KEY),
      ]);
      const supported = hardware && enrolled;
      setAvailable(supported);
      const on = supported && stored === '1';
      setEnabledState(on);
      if (on) setLocked(true);
      setReady(true);
    })().catch(() => setReady(true));
  }, []);

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    try {
      const result = await authenticate(t('lock.reason'));
      if (result.success) setLocked(false);
    } finally {
      prompting.current = false;
    }
  }, [t]);

  useEffect(() => {
    if (!enabled) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        backgroundedAt.current ??= Date.now();
      } else if (state === 'active') {
        if (shouldRelock(backgroundedAt.current, Date.now())) setLocked(true);
        backgroundedAt.current = null;
      }
    });
    return () => subscription.remove();
  }, [enabled]);

  const showLock = active && enabled && locked;
  useEffect(() => {
    if (showLock) unlock();
  }, [showLock, unlock]);

  const setEnabled = useCallback(async (next: boolean) => {
    if (next) {
      const result = await authenticate(t('lock.reason'));
      if (!result.success) return false;
    }
    await secureStorage.set(PREF_KEY, next ? '1' : '0');
    setEnabledState(next);
    return true;
  }, [t]);

  // Hold the first frame so locked content is never flashed before the preference loads.
  if (!ready) return <View style={styles.cover} />;

  return (
    <BiometricContext.Provider value={{ available, enabled, setEnabled }}>
      {children}
      {showLock ? (
        <View style={styles.cover} accessibilityViewIsModal importantForAccessibility="yes">
          <Txt variant="title">{t('lock.title')}</Txt>
          <Button title={t('lock.unlock')} onPress={unlock} icon="lock-open-outline" />
        </View>
      ) : null}
    </BiometricContext.Provider>
  );
}

const styles = StyleSheet.create({
  cover: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xl,
    padding: spacing.xl,
    zIndex: 1000,
  },
});
