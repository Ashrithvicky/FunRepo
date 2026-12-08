import React from 'react';
import { Tabs } from 'expo-router';
import { useAuth } from '../../auth/AuthContext';
import { PropertyTitle } from '../../components/PropertyTitle';
import { useT } from '../../i18n';
import { tabIcon as icon } from '../../components/tabIcon';
import { colors } from '../../theme';

export default function StaffTabs() {
  const { user } = useAuth();
  const t = useT();
  const isSuper = user?.role === 'superadmin';

  return (
    <Tabs
      screenOptions={{
        headerTitle: () => <PropertyTitle />,
        headerStyle: { backgroundColor: colors.surface },
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.brand600,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarLabelStyle: { fontWeight: '600', fontSize: 11 },
      }}
    >
      <Tabs.Screen name="dashboard" options={{ title: t('tab.dashboard'), tabBarIcon: icon('grid-outline', 'grid') }} />
      <Tabs.Screen name="tenants" options={{ title: t('tab.tenants'), tabBarIcon: icon('people-outline', 'people') }} />
      <Tabs.Screen name="rent" options={{ title: t('tab.rent'), tabBarIcon: icon('cash-outline', 'cash') }} />
      <Tabs.Screen
        name="portfolio"
        options={{
          title: t('tab.portfolio'),
          href: isSuper ? undefined : null,
          headerTitle: t('tab.portfolio'),
          tabBarIcon: icon('business-outline', 'business'),
        }}
      />
      <Tabs.Screen name="more" options={{ title: t('tab.more'), tabBarIcon: icon('menu-outline', 'menu') }} />
    </Tabs>
  );
}
