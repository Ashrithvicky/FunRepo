import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ArchivedNotice, NoProperty, useActiveProperty } from '../../components/StaffGate';
import { PeriodPicker } from '../../components/common';
import { Card, EmptyState, ErrorState, ListRow, Row, Screen, SectionHeader, SkeletonList, StatCard, Txt, Badge } from '../../components/ui';
import { useComplaints, usePayments, useSummary, propertyKey } from '../../hooks/queries';
import { errorMessage } from '../../hooks/useAction';
import { currentPeriod, formatMoney } from '../../lib/format';
import { colors, spacing } from '../../theme';

export default function Dashboard() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { id, property } = useActiveProperty();
  const [period, setPeriod] = useState(currentPeriod());
  const summary = useSummary(id, period);
  const payments = usePayments(id);
  const complaints = useComplaints(id);

  if (!id) {
    return (
      <Screen>
        <NoProperty />
      </Screen>
    );
  }

  const pending = payments.data?.filter((p) => p.status === 'pending').length ?? 0;
  const openTickets = complaints.data?.filter((c) => c.status !== 'resolved').length ?? 0;
  const s = summary.data;
  const refreshing = summary.isRefetching || payments.isRefetching;

  return (
    <Screen refreshing={refreshing} onRefresh={() => queryClient.invalidateQueries({ queryKey: propertyKey(id) })}>
      {property?.status === 'archived' ? <ArchivedNotice /> : null}
      <PeriodPicker value={period} onChange={setPeriod} />

      {summary.isPending ? (
        <SkeletonList rows={3} />
      ) : !s ? (
        <ErrorState message={errorMessage(summary.error)} onRetry={() => summary.refetch()} />
      ) : (
        <>
          <Row style={{ flexWrap: 'wrap' }}>
            <StatCard label="Occupancy" value={`${s.occupancyRate}%`} icon="bed-outline" tone="info" />
            <StatCard label="Beds occupied" value={`${s.occupiedBeds} / ${s.totalBeds}`} icon="people-outline" tone="neutral" />
          </Row>
          <Row style={{ flexWrap: 'wrap' }}>
            <StatCard label="Rent collected" value={formatMoney(s.collectedRent)} icon="checkmark-circle-outline" tone="success" />
            <StatCard label="Outstanding" value={formatMoney(s.outstandingRent)} icon="time-outline" tone={s.outstandingRent > 0 ? 'warning' : 'success'} />
          </Row>
          <Row style={{ flexWrap: 'wrap' }}>
            <StatCard label="Expenses" value={formatMoney(s.totalExpenses)} icon="receipt-outline" tone="danger" />
            <StatCard label="Net cash flow" value={formatMoney(s.netCashFlow)} icon="trending-up-outline" tone={s.netCashFlow >= 0 ? 'success' : 'danger'} />
          </Row>
        </>
      )}

      <Card style={{ paddingVertical: spacing.sm }}>
        <ListRow
          icon="shield-checkmark-outline"
          title="Payments to verify"
          subtitle="Tenant-submitted UTRs awaiting approval"
          right={<Badge label={String(pending)} tone={pending > 0 ? 'warning' : 'neutral'} />}
          onPress={() => router.push('/rent')}
        />
        <ListRow
          icon="construct-outline"
          title="Open maintenance tickets"
          right={<Badge label={String(openTickets)} tone={openTickets > 0 ? 'warning' : 'neutral'} />}
          onPress={() => router.push('/manage/complaints')}
        />
        <ListRow icon="notifications-outline" title="Send rent reminders" onPress={() => router.push('/manage/reminders')} />
      </Card>

      {s && s.expenseBreakdown.length > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <SectionHeader title="Expense breakdown" action={{ label: 'All expenses', onPress: () => router.push('/manage/expenses') }} />
          <Card>
            {s.expenseBreakdown.map((row) => (
              <Row key={row.category} style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
                <Txt>{row.category}</Txt>
                <Txt style={{ fontWeight: '700', color: colors.text }}>{formatMoney(row.cat_total)}</Txt>
              </Row>
            ))}
          </Card>
        </View>
      ) : s ? (
        <EmptyState icon="pie-chart-outline" title="No expenses this month" />
      ) : null}
    </Screen>
  );
}
