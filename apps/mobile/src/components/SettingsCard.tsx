import React, { useEffect, useState } from 'react';
import { Platform, Switch, View } from 'react-native';
import { useBiometric } from '../auth/BiometricLock';
import { ErrorBanner } from './common';
import { Card, Chips, Row, Txt } from './ui';
import { LOCALES, useI18n } from '../i18n';
import { disablePush, enablePush, isPushPreferenceEnabled } from '../lib/push';
import { colors, spacing } from '../theme';

const pushMessages = {
  unsupported: 'Notifications need a physical Android or iOS device.',
  denied: 'Notifications are blocked. Allow them for StayDesk in your phone settings.',
  not_configured: 'Notifications are not configured for this build of the app yet.',
  failed: 'Could not turn on notifications. Check your connection and try again.',
} as const;

export function SettingsCard() {
  const { t, locale, setLocale } = useI18n();
  const biometric = useBiometric();
  const [pushOn, setPushOn] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    isPushPreferenceEnabled().then((value) => setPushOn(value === true)).catch(() => {});
  }, []);

  const togglePush = async (next: boolean) => {
    setMessage(null);
    if (!next) {
      await disablePush(true);
      setPushOn(false);
      return;
    }
    const result = await enablePush();
    setPushOn(result.ok);
    if (!result.ok) setMessage(pushMessages[result.reason]);
  };

  const toggleBiometric = async (next: boolean) => {
    setMessage(null);
    if (!(await biometric.setEnabled(next)) && next) setMessage('Authentication was not completed, so the app lock stays off.');
  };

  return (
    <Card style={{ gap: spacing.md }}>
      <Txt variant="heading">{t('settings.title')}</Txt>
      <ErrorBanner message={message} />
      <Txt variant="label">{t('settings.language')}</Txt>
      <Chips value={locale} onChange={setLocale} options={LOCALES} />

      {Platform.OS !== 'web' ? (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="label">{t('settings.biometric')}</Txt>
              {!biometric.available ? <Txt variant="caption">{t('settings.biometricUnavailable')}</Txt> : null}
            </View>
            <Switch
              accessibilityLabel={t('settings.biometric')}
              value={biometric.enabled}
              disabled={!biometric.available}
              onValueChange={toggleBiometric}
              trackColor={{ true: colors.brand600 }}
            />
          </Row>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="label">{t('settings.notifications')}</Txt>
              <Txt variant="caption">{t('settings.notificationsHelp')}</Txt>
            </View>
            <Switch accessibilityLabel={t('settings.notifications')} value={pushOn} onValueChange={togglePush} trackColor={{ true: colors.brand600 }} />
          </Row>
        </>
      ) : null}
      <Txt variant="caption">{t('settings.appearance')}</Txt>
    </Card>
  );
}
