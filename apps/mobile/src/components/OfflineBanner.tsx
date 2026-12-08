import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNetworkState } from 'expo-network';
import { useT } from '../i18n';
import { toneColors } from '../theme';

/** Shown while the device is offline; saved data stays readable, changes need a connection. */
export function OfflineBanner() {
  const network = useNetworkState();
  const t = useT();
  if (network.isConnected !== false && network.isInternetReachable !== false) return null;
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.banner}>
      <Text style={styles.text}>{t('offline.banner')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: toneColors.warning.bg, paddingVertical: 6, paddingHorizontal: 12 },
  text: { color: toneColors.warning.fg, fontWeight: '600', fontSize: 12, textAlign: 'center' },
});
