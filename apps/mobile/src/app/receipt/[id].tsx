import React from 'react';
import { Share } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { QueryScreen } from '../../components/QueryScreen';
import { Button, Card, Row, Txt } from '../../components/ui';
import { paymentsApi } from '../../lib/api';
import { formatDate, formatMoney, formatPeriod } from '../../lib/format';
import type { Receipt } from '../../lib/types';
import { colors, spacing } from '../../theme';

const receiptText = (r: Receipt) =>
  [
    `Rent receipt ${r.receipt_no}`,
    r.property_name,
    `Received from ${r.tenant_name} (Room ${r.room_number}, Bed ${r.bed_number})`,
    `Amount ${formatMoney(r.amount)} for ${formatPeriod(r.period)}`,
    `Paid on ${formatDate(r.date)} via ${r.method} (ref ${r.ref})`,
  ].join('\n');

export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({ queryKey: ['receipt', id], queryFn: () => paymentsApi.receipt(Number(id)), enabled: Boolean(id) });

  return (
    <QueryScreen query={query}>
      {(r) => (
        <>
          <Card style={{ gap: spacing.md }}>
            <Txt variant="caption">Receipt no.</Txt>
            <Txt variant="title" selectable>
              {r.receipt_no}
            </Txt>
            <Txt variant="heading">{r.property_name}</Txt>
            <Txt variant="caption">{[r.property_address, r.property_city].filter(Boolean).join(', ')}</Txt>
            <Row style={{ height: 1, backgroundColor: colors.border }}>{null}</Row>
            <Line label="Received from" value={r.tenant_name ?? '-'} />
            <Line label="Room / Bed" value={`${r.room_number ?? '-'} / ${r.bed_number ?? '-'}`} />
            <Line label="For month" value={formatPeriod(r.period)} />
            <Line label="Paid on" value={formatDate(r.date)} />
            <Line label="Method" value={r.method} />
            <Line label="Reference" value={r.ref} />
            <Line label="Amount" value={formatMoney(r.amount)} strong />
          </Card>
          <Button title="Share receipt" icon="share-outline" onPress={() => Share.share({ message: receiptText(r) })} />
        </>
      )}
    </QueryScreen>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <Txt variant="caption">{label}</Txt>
      <Txt style={{ fontWeight: strong ? '800' : '500', fontSize: strong ? 18 : 15 }}>{value}</Txt>
    </Row>
  );
}
