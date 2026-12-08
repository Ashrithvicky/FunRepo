import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, Text } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { toneColors, type Tone } from '../theme';

interface ToastApi {
  show: (message: string, tone?: Tone) => void;
}

const ToastContext = createContext<ToastApi>({ show: () => {} });

export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<{ message: string; tone: Tone } | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();

  const show = useCallback(
    (message: string, tone: Tone = 'success') => {
      if (timer.current) clearTimeout(timer.current);
      setToast({ message, tone });
      if (tone === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (tone === 'danger') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      const native = Platform.OS !== 'web';
      Animated.timing(opacity, { toValue: 1, duration: 150, useNativeDriver: native }).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 250, useNativeDriver: native }).start(() => setToast(null));
      }, 3200);
    },
    [opacity],
  );

  const value = useMemo(() => ({ show }), [show]);
  const palette = toast ? toneColors[toast.tone === 'neutral' ? 'info' : toast.tone] : null;

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast && palette ? (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[styles.toast, { top: insets.top + 8, opacity, backgroundColor: palette.bg, borderColor: palette.fg }]}
        >
          <Text style={[styles.text, { color: palette.fg }]}>{toast.message}</Text>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  toast: { position: 'absolute', left: 16, right: 16, padding: 14, borderRadius: 12, borderWidth: 1, zIndex: 100 },
  text: { fontSize: 14, fontWeight: '600' },
});
