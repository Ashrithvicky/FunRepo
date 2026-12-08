import React from 'react';
import { Tabs } from 'expo-router';
import { tabIcon as icon } from '../../components/tabIcon';
import { useT } from '../../i18n';
import { colors } from '../../theme';

export default function TenantTabs() {
  const t = useT();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTitleStyle: { fontWeight: '700', color: colors.text },
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.brand600,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarLabelStyle: { fontWeight: '600', fontSize: 11 },
      }}
    >
      <Tabs.Screen name="home" options={{ title: t('tab.home'), tabBarIcon: icon('home-outline', 'home') }} />
      <Tabs.Screen name="payments" options={{ title: t('tab.payments'), tabBarIcon: icon('card-outline', 'card') }} />
      <Tabs.Screen name="tickets" options={{ title: t('tab.tickets'), tabBarIcon: icon('construct-outline', 'construct') }} />
      <Tabs.Screen name="requests" options={{ title: t('tab.requests'), tabBarIcon: icon('clipboard-outline', 'clipboard') }} />
      <Tabs.Screen name="more" options={{ title: t('tab.more'), tabBarIcon: icon('menu-outline', 'menu') }} />
    </Tabs>
  );
}
