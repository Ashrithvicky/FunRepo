import React, { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Stack, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as SplashScreen from 'expo-splash-screen';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AuthProvider, useAuth } from '../auth/AuthContext';
import { BiometricLock } from '../auth/BiometricLock';
import { OfflineBanner } from '../components/OfflineBanner';
import { ToastProvider } from '../components/Toast';
import { Button, ErrorState, FullScreenLoader } from '../components/ui';
import { useOfflineCache } from '../hooks/useOfflineCache';
import { I18nProvider } from '../i18n';
import { ApiError } from '../lib/api/client';
import { enablePush, isPushPreferenceEnabled } from '../lib/push';
import { safeNotificationPath } from '../lib/notificationPath';
import { colors } from '../theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Kept long enough that saved data restored at start-up is not discarded before it is shown.
      gcTime: 24 * 60 * 60 * 1000,
      retry: (failureCount, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failureCount < 2,
    },
  },
});

const headerOptions = {
  headerTintColor: colors.brand700,
  headerStyle: { backgroundColor: colors.surface },
  headerTitleStyle: { fontWeight: '700' as const, color: colors.text },
  headerBackButtonDisplayMode: 'minimal' as const,
  contentStyle: { backgroundColor: colors.bg },
};

function Gate() {
  const { status, user, bootError, retryBoot, signOut } = useAuth();

  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync().catch(() => {});
  }, [status]);

  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'error') {
    return (
      <>
        <ErrorState message={bootError ?? 'Unable to reach the server.'} onRetry={retryBoot} />
        <Button title="Sign out" variant="ghost" onPress={signOut} />
      </>
    );
  }

  const signedIn = status === 'signedIn' && user !== null;
  const isStaff = signedIn && user.role !== 'tenant';
  const isSuper = signedIn && user.role === 'superadmin';
  const isTenant = signedIn && user.role === 'tenant';

  return (
    <BiometricLock active={signedIn}>
      <SessionEffects userId={signedIn ? user.id : undefined} />
      <OfflineBanner />
      <Stack screenOptions={headerOptions}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
          <Stack.Screen name="admin-signup" options={{ title: 'Request admin access' }} />
          <Stack.Screen name="apply" options={{ title: 'Tenant application' }} />
          <Stack.Screen name="forgot-password" options={{ title: 'Reset password' }} />
        </Stack.Protected>
      <Stack.Protected guard={isStaff}>
        <Stack.Screen name="(staff)" options={{ headerShown: false }} />
        <Stack.Screen name="manage/rooms" options={{ title: 'Rooms & Beds' }} />
        <Stack.Screen name="manage/reminders" options={{ title: 'Rent Reminders' }} />
        <Stack.Screen name="manage/expenses" options={{ title: 'Expenses' }} />
        <Stack.Screen name="manage/complaints" options={{ title: 'Maintenance Tickets' }} />
        <Stack.Screen name="manage/stay-requests" options={{ title: 'Stay Requests' }} />
        <Stack.Screen name="manage/applications" options={{ title: 'Tenant Applications' }} />
        <Stack.Screen name="manage/notices" options={{ title: 'Notices' }} />
        <Stack.Screen name="manage/backup" options={{ title: 'Backup & Export' }} />
      </Stack.Protected>
      <Stack.Protected guard={isSuper}>
        <Stack.Screen name="super/admins" options={{ title: 'Property Admins' }} />
        <Stack.Screen name="super/requests" options={{ title: 'Admin Requests' }} />
        <Stack.Screen name="super/deletion-requests" options={{ title: 'Account Deletion Requests' }} />
        <Stack.Screen name="super/audit" options={{ title: 'Audit Log' }} />
      </Stack.Protected>
      <Stack.Protected guard={isTenant}>
        <Stack.Screen name="(tenant)" options={{ headerShown: false }} />
        <Stack.Screen name="tenant-area/notices" options={{ title: 'Notices' }} />
        <Stack.Screen name="tenant-area/roommates" options={{ title: 'Roommates' }} />
        <Stack.Screen name="tenant-area/ledger" options={{ title: 'Rent Ledger' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="profile" options={{ title: 'My Account' }} />
        <Stack.Screen name="receipt/[id]" options={{ title: 'Receipt' }} />
      </Stack.Protected>
      </Stack>
    </BiometricLock>
  );
}

function SessionEffects({ userId }: { userId: number | undefined }) {
  const router = useRouter();
  useOfflineCache(userId);

  useEffect(() => {
    if (userId === undefined || Platform.OS === 'web') return;
    isPushPreferenceEnabled()
      .then((preference) => (preference === false ? null : enablePush()))
      .catch(() => {});
  }, [userId]);

  const lastResponse = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (userId === undefined || !lastResponse) return;
    const id = lastResponse.notification.request.identifier;
    const path = safeNotificationPath(lastResponse.notification.request.content.data);
    if (path && handled.current !== id) {
      handled.current = id;
      router.push(path as never);
    }
  }, [lastResponse, router, userId]);
  return null;
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <I18nProvider>
            <ToastProvider>
              <AuthProvider>
                <StatusBar style="auto" />
                <Gate />
              </AuthProvider>
            </ToastProvider>
          </I18nProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
