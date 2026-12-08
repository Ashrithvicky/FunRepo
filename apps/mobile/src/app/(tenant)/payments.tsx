import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { PaySheet } from '../../components/PaySheet';
import { PaymentStatusBadge } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Card, Fab, Row, Txt } from '../../components/ui';
import { useTenantPayments, useTenantStay } from '../../hooks/queries';
import { formatDate, formatMoney, formatPeriod } from '../../lib/format';
import { colors, spacing } from '../../theme';

export default function TenantPayments() {
  const router = useRouter();
  const query = useTenantPayments();
  const stay = useTenantStay();
  const [paying, setPaying] = useState(false);

  return (
    <View style={{ flex: 1 }}>
      <QueryScreen
        query={query}
        isEmpty={(d) => d.length === 0}
        empty={{ icon: 'card-outline', title: 'No payments yet', message: 'Tap + to submit your rent payment.' }}
      >
        {(payments) => (
          <View style={{ gap: spacing.md }}>
            {payments.map((payment) => {
              const hasReceipt = payment.status === 'paid' || payment.status === null;
              return (
                <Card key={payment.id} onPress={hasReceipt ? () => router.push({ pathname: '/receipt/[id]', params: { id: payment.id } }) : undefined} style={{ gap: 6 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Txt variant="heading">{formatMoney(payment.amount)}</Txt>
                    <PaymentStatusBadge status={payment.status} />
                  </Row>
                  <Txt variant="caption">
                    {formatPeriod(payment.period)} · {payment.method} · {formatDate(payment.date)}
                  </Txt>
                  <Txt variant="caption" selectable>
                    Ref: {payment.ref}
                  </Txt>
                  {payment.status === 'rejected' && payment.review_note ? (
                    <Txt variant="caption" style={{ color: colors.danger }}>
                      Reason: {payment.review_note}
                    </Txt>
                  ) : null}
                  {hasReceipt ? (
                    <Txt variant="caption" style={{ color: colors.brand600 }}>
                      Receipt {payment.receipt_no} · tap to view
                    </Txt>
                  ) : null}
                </Card>
              );
            })}
          </View>
        )}
      </QueryScreen>
      <Fab label="Pay rent" onPress={() => setPaying(true)} />
      <PaySheet stay={stay.data} visible={paying} onClose={() => setPaying(false)} />
    </View>
  );
}
