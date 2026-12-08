import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { authApi } from './api';
import { secureStorage } from './secureStorage';

const TOKEN_KEY = 'staydesk_push_token';
const PREF_KEY = 'staydesk_push_pref';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export type PushResult = { ok: true } | { ok: false; reason: 'unsupported' | 'denied' | 'not_configured' | 'failed' };

export async function isPushPreferenceEnabled(): Promise<boolean | null> {
  const stored = await secureStorage.get(PREF_KEY);
  return stored === null ? null : stored === '1';
}

/** Asks for permission if needed, then registers this device with the API. */
export async function enablePush(): Promise<PushResult> {
  if (Platform.OS === 'web' || !Device.isDevice) return { ok: false, reason: 'unsupported' };
  try {
    if (Platform.OS === 'android') {
      // eslint-disable-next-line import/namespace -- re-exported through `export *`, which the lint rule cannot follow
      await Notifications.setNotificationChannelAsync('default', { name: 'StayDesk', importance: Notifications.AndroidImportance.DEFAULT });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') {
      await secureStorage.set(PREF_KEY, '0');
      return { ok: false, reason: 'denied' };
    }
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return { ok: false, reason: 'not_configured' };
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await authApi.registerPushToken(token, Platform.OS === 'ios' ? 'ios' : 'android');
    await secureStorage.set(TOKEN_KEY, token);
    await secureStorage.set(PREF_KEY, '1');
    return { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Stops notifications for this device, e.g. when the user turns them off or signs out. */
export async function disablePush(rememberChoice: boolean): Promise<void> {
  const token = await secureStorage.get(TOKEN_KEY);
  if (token) {
    try {
      await authApi.removePushToken(token);
    } catch {
      // The server also reassigns a token to whoever signs in next on this device.
    }
    await secureStorage.remove(TOKEN_KEY);
  }
  if (rememberChoice) await secureStorage.set(PREF_KEY, '0');
}
