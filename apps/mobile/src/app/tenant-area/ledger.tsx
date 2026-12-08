import React, { useState } from 'react';
import { View } from 'react-native';
import { PeriodPicker } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Card, Row, Txt } from '../../components/ui';
import { useTenantLedger } from '../../hooks/queries';
import { currentPeriod, formatMoney, formatPeriod, shiftPeriod } from '../../lib/format';
import { spacing } from '../../theme';

export default function Ledger() {
  const [end, setEnd] = useState(currentPeriod);
  const start = shiftPeriod(end, -11);
  const query = useTenantLedger(start, end);

  return (
    <QueryScreen
      query={query}
      header={
        <View style={{ gap: spacing.md }}>
          <PeriodPicker value={end} onChange={setEnd} />
          <Txt variant="caption">
            Showing up to 12 months ending {formatPeriod(end)}. Past rent is estimated using your current rent; only approved payments count.
          </Txt>
        </View>
      }
      isEmpty={(rows) => rows.length === 0}
      empty={{ icon: 'receipt-outline', title: 'No ledger entries', message: 'No months in this range fall within your stay.' }}
    >
      {(rows) => (
        <View style={{ gap: spacing.md }}>
          {rows.map((row) => (
            <Card key={row.period} style={{ gap: 6 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt variant="heading">{formatPeriod(row.period)}</Txt>
                <Txt variant="label">Due {formatMoney(row.balance)}</Txt>
              </Row>
              <Txt variant="caption">Rent {formatMoney(row.rentDue)} · Paid {formatMoney(row.paid)}</Txt>
            </Card>
          ))}
        </View>
      )}
    </QueryScreen>
  );
}
