import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { PaySheet } from '../../components/PaySheet';
import { Badge, Button, Card, ErrorState, Row, Screen, SectionHeader, SkeletonList, Txt } from '../../components/ui';
import { useNotices, useTenantPayments, useTenantStay } from '../../hooks/queries';
import { errorMessage } from '../../hooks/useAction';
import { formatDate, formatMoney, formatPeriod } from '../../lib/format';
import { colors, radius, spacing } from '../../theme';

export default function TenantHome() {
  const router = useRouter();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const stay = useTenantStay();
  const payments = useTenantPayments();
  const notices = useNotices(stay.data?.property_id);
  const [paying, setPaying] = useState(false);

  const s = stay.data;
  const pending = payments.data?.filter((p) => p.status === 'pending') ?? [];
  const progress = s && s.rent > 0 ? Math.min(1, s.currentMonthPaid / s.rent) : 0;

  return (
    <Screen refreshing={stay.isRefetching} onRefresh={() => queryClient.invalidateQueries({ queryKey: ['tenant'] })}>
      <Txt variant="title">Hi, {user?.name.split(' ')[0]} 👋</Txt>

      {stay.isPending ? (
        <SkeletonList rows={3} />
      ) : !s ? (
        <ErrorState message={errorMessage(stay.error)} onRetry={() => stay.refetch()} />
      ) : (
        <>
          <Card style={{ gap: spacing.sm }}>
            <Txt variant="caption">Your stay</Txt>
            <Txt variant="heading" style={{ fontSize: 18 }}>
              {s.property_name}
            </Txt>
            <Txt variant="muted">
              Room {s.room_number} · Bed {s.bed_number} · Floor {s.floor} · {s.room_type}
            </Txt>
            <Txt variant="caption">Joined {formatDate(s.joined_date)}</Txt>
          </Card>

          <Card style={{ gap: spacing.md }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Txt variant="heading">Rent · {formatPeriod(s.currentPeriod)}</Txt>
              <Badge label={s.currentMonthDue > 0 ? 'Due' : 'Paid'} tone={s.currentMonthDue > 0 ? 'warning' : 'success'} />
            </Row>
            <Txt variant="title">{formatMoney(s.currentMonthDue)}</Txt>
            <View style={{ height: 8, borderRadius: radius.pill, backgroundColor: colors.neutralBg, overflow: 'hidden' }}>
              <View style={{ width: `${progress * 100}%`, height: 8, backgroundColor: colors.success }} />
            </View>
            <Txt variant="caption">
              {formatMoney(s.currentMonthPaid)} paid of {formatMoney(s.rent)}
            </Txt>
            {pending.length > 0 ? (
              <Txt variant="caption" style={{ color: colors.warning }}>
                {pending.length} payment{pending.length > 1 ? 's' : ''} awaiting admin verification
              </Txt>
            ) : null}
            <Button title="Pay rent" icon="card-outline" onPress={() => setPaying(true)} />
          </Card>

          <SectionHeader title="Latest notices" action={{ label: 'View all', onPress: () => router.push('/tenant-area/notices') }} />
          {(notices.data ?? []).slice(0, 2).map((notice) => (
            <Card key={notice.id} style={{ gap: 4 }}>
              <Txt variant="heading">{notice.title}</Txt>
              <Txt variant="muted" numberOfLines={2}>
                {notice.message}
              </Txt>
              <Txt variant="caption">{formatDate(notice.created_at)}</Txt>
            </Card>
          ))}
          {notices.data?.length === 0 ? <Txt variant="muted">No notices from management.</Txt> : null}
        </>
      )}
      <PaySheet stay={s} visible={paying} onClose={() => setPaying(false)} />
    </Screen>
  );
}
