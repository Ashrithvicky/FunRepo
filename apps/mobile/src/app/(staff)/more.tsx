import React from 'react';
import { useRouter, type Href } from 'expo-router';
import { useAuth } from '../../auth/AuthContext';
import { Avatar, Card, ListRow, Row, Screen, SectionHeader, Txt } from '../../components/ui';
import { spacing } from '../../theme';

type Item = { title: string; subtitle: string; icon: React.ComponentProps<typeof ListRow>['icon']; href: Href };

export default function More() {
  const router = useRouter();
  const { user } = useAuth();
  const isSuper = user?.role === 'superadmin';

  const manage: Item[] = [
    { title: 'Rooms & Beds', subtitle: 'Occupancy, add or remove rooms', icon: 'bed-outline', href: '/manage/rooms' },
    { title: 'Rent reminders', subtitle: 'Send WhatsApp reminders for dues', icon: 'notifications-outline', href: '/manage/reminders' },
    { title: 'Expenses', subtitle: 'Track and report spending', icon: 'receipt-outline', href: '/manage/expenses' },
    { title: 'Maintenance tickets', subtitle: 'Complaints raised by tenants', icon: 'construct-outline', href: '/manage/complaints' },
    { title: 'Stay requests', subtitle: 'Review tenant requests', icon: 'clipboard-outline', href: '/manage/stay-requests' },
    { title: 'Tenant applications', subtitle: 'Invitations and check-in queue', icon: 'person-add-outline', href: '/manage/applications' },
    { title: 'Notices', subtitle: 'Announcements to tenants', icon: 'megaphone-outline', href: '/manage/notices' },
    { title: 'Backup & export', subtitle: 'Download an Excel backup', icon: 'download-outline', href: '/manage/backup' },
  ];
  const platform: Item[] = [
    { title: 'Property admins', subtitle: 'Appoint, suspend and set permissions', icon: 'shield-outline', href: '/super/admins' },
    { title: 'Admin requests', subtitle: 'Approve or reject sign-ups', icon: 'person-add-outline', href: '/super/requests' },
    { title: 'Account deletion requests', subtitle: 'Review tenant and admin requests', icon: 'person-remove-outline', href: '/super/deletion-requests' },
    { title: 'Audit log', subtitle: 'Who did what, and when', icon: 'list-outline', href: '/super/audit' },
  ];

  const render = (items: Item[]) => (
    <Card style={{ paddingVertical: spacing.xs }}>
      {items.map((item) => (
        <ListRow key={item.title} title={item.title} subtitle={item.subtitle} icon={item.icon} onPress={() => router.push(item.href)} />
      ))}
    </Card>
  );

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
          {user?.email} · {isSuper ? 'Super Admin' : 'Property Admin'}
        </Txt>
      </Card>
      <SectionHeader title="Manage property" />
      {render(manage)}
      {isSuper ? (
        <>
          <SectionHeader title="Platform" />
          {render(platform)}
        </>
      ) : null}
    </Screen>
  );
}
