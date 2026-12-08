import React from 'react';
import { Linking } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../auth/AuthContext';
import { Avatar, Card, ListRow, Row, Screen, Txt } from '../../components/ui';
import { useTenantStay } from '../../hooks/queries';
import { spacing } from '../../theme';

export default function TenantMore() {
  const router = useRouter();
  const { user } = useAuth();
  const stay = useTenantStay().data;

  return (
    <Screen>
      <Card onPress={() => router.push('/profile')}>
        <Row>
          <Avatar name={user?.name ?? '?'} size={48} />
          <Txt variant="heading" style={{ flex: 1 }}>
            {user?.name}
          </Txt>
        </Row>
        <Txt variant="caption" style={{ marginTop: 4 }}>
          {user?.email} · {stay?.property_name}
        </Txt>
      </Card>
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListRow icon="megaphone-outline" title="Notices" subtitle="Announcements from management" onPress={() => router.push('/tenant-area/notices')} />
        <ListRow icon="people-outline" title="Roommates" subtitle="Who shares your room" onPress={() => router.push('/tenant-area/roommates')} />
        <ListRow icon="receipt-outline" title="Rent ledger" subtitle="Monthly rent and payments" onPress={() => router.push('/tenant-area/ledger')} />
        {stay?.property_phone ? <ListRow icon="call-outline" title="Call property" subtitle={stay.property_phone} onPress={() => Linking.openURL(`tel:${stay.property_phone}`)} /> : null}
        <ListRow icon="person-circle-outline" title="My account" subtitle="Password and sign out" onPress={() => router.push('/profile')} />
      </Card>
    </Screen>
  );
}
