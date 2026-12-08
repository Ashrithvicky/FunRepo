import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { NoProperty, useActiveProperty } from '../../components/StaffGate';
import { PeriodPicker } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Badge, Button, Card, Chips, Row, Screen, Txt } from '../../components/ui';
import { useReminders } from '../../hooks/queries';
import { currentPeriod, formatMoney } from '../../lib/format';
import { spacing } from '../../theme';

export default function Reminders() {
  const { id } = useActiveProperty();
  const [period, setPeriod] = useState(currentPeriod());
  const [view, setView] = useState<'due' | 'paid'>('due');
  const query = useReminders(id, period);

  if (!id) {
    return (
      <Screen>
        <NoProperty />
      </Screen>
    );
  }

  return (
    <QueryScreen
      query={query}
      header={
        <View style={{ gap: spacing.md }}>
          <PeriodPicker value={period} onChange={setPeriod} />
          <Chips
            options={[
              { value: 'due', label: 'Pending dues' },
              { value: 'paid', label: 'Fully paid' },
            ]}
            value={view}
            onChange={setView}
          />
        </View>
      }
      isEmpty={(d) => d.filter((t) => t.isFullyPaid === (view === 'paid')).length === 0}
      empty={{ icon: 'checkmark-done-outline', title: view === 'due' ? 'Everyone has paid' : 'No fully paid tenants yet' }}
    >
      {(tenants) => (
        <View style={{ gap: spacing.md }}>
          {tenants
            .filter((t) => t.isFullyPaid === (view === 'paid'))
            .map((tenant) => (
              <Card key={tenant.id} style={{ gap: spacing.sm }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="heading">{tenant.name}</Txt>
                  <Badge label={tenant.isFullyPaid ? 'Paid' : `Due ${formatMoney(tenant.balance)}`} tone={tenant.isFullyPaid ? 'success' : 'warning'} />
                </Row>
                <Txt variant="caption">
                  Room {tenant.room_number} · Bed {tenant.bed_number} · Rent {formatMoney(tenant.rent)} · Paid {formatMoney(tenant.paid_amount)}
                </Txt>
                {!tenant.isFullyPaid ? (
                  <Row>
                    <Button style={{ flex: 1 }} small icon="logo-whatsapp" title="Remind" onPress={() => Linking.openURL(tenant.whatsappUrl)} />
                    <Button style={{ flex: 1 }} small variant="secondary" icon="call-outline" title="Call" onPress={() => Linking.openURL(`tel:${tenant.phone}`)} />
                  </Row>
                ) : null}
              </Card>
            ))}
        </View>
      )}
    </QueryScreen>
  );
}
