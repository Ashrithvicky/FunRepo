import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArchivedNotice, NoProperty, useActiveProperty } from '../../components/StaffGate';
import { ErrorBanner, PaymentStatusBadge, PeriodPicker, Select, confirmAction } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Sheet } from '../../components/Sheet';
import { Button, Card, Chips, Fab, Field, Row, Screen, Txt } from '../../components/ui';
import { propertyKey, usePayments, useTenants } from '../../hooks/queries';
import { useAction } from '../../hooks/useAction';
import { useResetOnChange } from '../../hooks/useResetOnChange';
import { paymentsApi } from '../../lib/api';
import { newIdempotencyKey } from '../../lib/api/client';
import { currentPeriod, formatDate, formatMoney, formatPeriod, isIsoDate, parseAmount, todayIso } from '../../lib/format';
import { DateField } from '../../components/DateField';
import type { Payment, PaymentMethod } from '../../lib/types';
import { colors, spacing } from '../../theme';

type View_ = 'verify' | 'all';
const METHODS: PaymentMethod[] = ['UPI', 'Cash', 'Bank transfer', 'Cheque', 'Other'];

export default function Rent() {
  const router = useRouter();
  const { id, property, canWrite } = useActiveProperty();
  const [period, setPeriod] = useState(currentPeriod());
  const [view, setView] = useState<View_>('verify');
  const [recording, setRecording] = useState(false);
  const [rejecting, setRejecting] = useState<Payment | null>(null);
  // "To verify" ignores the period: a pending payment must stay visible until reviewed.
  const query = usePayments(id, view === 'all' ? period : undefined);

  const approve = useAction((payment: Payment) => paymentsApi.review(payment.id, 'approve'), {
    invalidate: [propertyKey(id)],
    success: (r) => (r.receipt_no ? `Approved · receipt ${r.receipt_no}` : 'Approved'),
  });

  if (!id) {
    return (
      <Screen>
        <NoProperty />
      </Screen>
    );
  }

  const header = (
    <View style={{ gap: spacing.md }}>
      {property?.status === 'archived' ? <ArchivedNotice /> : null}
      <Chips
        options={[
          { value: 'verify', label: 'To verify' },
          { value: 'all', label: 'All payments' },
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'all' ? <PeriodPicker value={period} onChange={setPeriod} /> : null}
      <ErrorBanner message={approve.error} />
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <QueryScreen
        query={query}
        header={header}
        isEmpty={(d) => (view === 'verify' ? d.filter((p) => p.status === 'pending').length === 0 : d.length === 0)}
        empty={
          view === 'verify'
            ? { icon: 'checkmark-done-outline', title: 'Nothing to verify', message: 'Tenant-submitted payments appear here for approval.' }
            : { icon: 'cash-outline', title: `No payments for ${formatPeriod(period)}` }
        }
      >
        {(payments) => (
          <View style={{ gap: spacing.md }}>
            {(view === 'verify' ? payments.filter((p) => p.status === 'pending') : payments).map((payment) => (
              <Card key={payment.id} onPress={payment.status === 'paid' || payment.status === null ? () => router.push({ pathname: '/receipt/[id]', params: { id: payment.id } }) : undefined} style={{ gap: spacing.sm }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="heading">{payment.tenant_name ?? 'Tenant'}</Txt>
                  <Txt variant="heading">{formatMoney(payment.amount)}</Txt>
                </Row>
                <Txt variant="caption">
                  Room {payment.room_number ?? '-'} · {formatPeriod(payment.period)} · {payment.method} · {formatDate(payment.date)}
                </Txt>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="caption" selectable>
                    Ref: {payment.ref}
                  </Txt>
                  <PaymentStatusBadge status={payment.status} />
                </Row>
                {payment.status === 'pending' && canWrite ? (
                  <Row>
                    <Button style={{ flex: 1 }} small variant="secondary" title="Reject" onPress={() => setRejecting(payment)} />
                    <Button
                      style={{ flex: 1 }}
                      small
                      title="Approve"
                      loading={approve.loading}
                      onPress={() => confirmAction('Approve payment?', `${formatMoney(payment.amount)} from ${payment.tenant_name}. A receipt will be issued.`, 'Approve', () => approve.run(payment))}
                    />
                  </Row>
                ) : null}
              </Card>
            ))}
          </View>
        )}
      </QueryScreen>

      {canWrite ? <Fab label="Record payment" onPress={() => setRecording(true)} /> : null}
      <RejectSheet payment={rejecting} propertyId={id} onClose={() => setRejecting(null)} />
      <RecordPaymentSheet propertyId={id} visible={recording} onClose={() => setRecording(false)} />
    </View>
  );
}

function RejectSheet({ payment, propertyId, onClose }: { payment: Payment | null; propertyId: number; onClose: () => void }) {
  const [note, setNote] = useState('');
  const reject = useAction((p: Payment) => paymentsApi.review(p.id, 'reject', note.trim() || undefined), {
    invalidate: [propertyKey(propertyId)],
    success: 'Payment rejected',
    onSuccess: () => {
      setNote('');
      onClose();
    },
  });
  return (
    <Sheet visible={payment !== null} title="Reject payment" onClose={onClose}>
      <ErrorBanner message={reject.error} />
      <Txt variant="muted">
        {payment ? `${formatMoney(payment.amount)} from ${payment.tenant_name} (ref ${payment.ref})` : ''}
      </Txt>
      <Field label="Reason (optional)" value={note} onChangeText={setNote} multiline maxLength={500} placeholder="e.g. UTR not found in bank statement" />
      <Button variant="danger" title="Reject payment" loading={reject.loading} onPress={() => payment && reject.run(payment)} />
    </Sheet>
  );
}

function RecordPaymentSheet({ propertyId, visible, onClose }: { propertyId: number; visible: boolean; onClose: () => void }) {
  const tenants = useTenants(visible ? propertyId : undefined, 'active');
  const [tenantId, setTenantId] = useState<number | null>(null);
  const [period, setPeriod] = useState(currentPeriod());
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('Cash');
  const [ref, setRef] = useState('');
  const [date, setDate] = useState(todayIso());
  const [touched, setTouched] = useState(false);
  const [key, setKey] = useState(newIdempotencyKey);

  useResetOnChange(visible, (open) => {
    if (!open) return;
    setTenantId(null);
    setPeriod(currentPeriod());
    setAmount('');
    setRef('');
    setDate(todayIso());
    setMethod('Cash');
    setTouched(false);
    setKey(newIdempotencyKey());
  });

  const parsed = parseAmount(amount);
  const errors = {
    tenant: tenantId === null ? 'Choose a tenant' : null,
    amount: parsed === null ? 'Enter an amount (max 2 decimals)' : null,
    ref: !ref.trim() ? 'Enter a reference (receipt/UTR no.)' : null,
    date: !isIsoDate(date) ? 'Use YYYY-MM-DD' : null,
  };

  const action = useAction(
    () => paymentsApi.record(propertyId, { tenantId: tenantId!, period, amount: parsed!, method, ref: ref.trim(), date }, key),
    { invalidate: [propertyKey(propertyId)], success: (r) => `Recorded · receipt ${r.receipt_no}`, onSuccess: onClose },
  );

  const submit = () => {
    setTouched(true);
    if (!Object.values(errors).some(Boolean)) action.run();
  };

  return (
    <Sheet visible={visible} title="Record payment" onClose={onClose}>
      <ErrorBanner message={action.error} />
      <Select
        label="Tenant"
        value={tenantId}
        placeholder={tenants.isPending ? 'Loading…' : 'Choose a tenant'}
        options={(tenants.data ?? []).map((t) => ({ value: t.id, label: t.name, subtitle: `Room ${t.room_number} · ${formatMoney(t.rent)}/month` }))}
        onChange={(v) => {
          setTenantId(v);
          const tenant = tenants.data?.find((t) => t.id === v);
          if (tenant && !amount) setAmount(String(Math.max(0, tenant.rent - (tenant.current_month_paid ?? 0)) || tenant.rent));
        }}
      />
      {touched && errors.tenant ? <Txt variant="caption" style={{ color: colors.danger }}>{errors.tenant}</Txt> : null}
      <View style={{ gap: 6 }}>
        <Txt variant="label">For month</Txt>
        <PeriodPicker value={period} onChange={setPeriod} />
      </View>
      <Field label="Amount (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" error={touched ? errors.amount : null} />
      <View style={{ gap: 6 }}>
        <Txt variant="label">Method</Txt>
        <Chips options={METHODS.map((m) => ({ value: m, label: m }))} value={method} onChange={setMethod} />
      </View>
      <Field label="Reference" value={ref} onChangeText={setRef} autoCapitalize="characters" error={touched ? errors.ref : null} hint="Must be unique in this property." />
      <DateField label="Payment date" value={date} onChange={setDate} error={touched ? errors.date : null} />
      <Button title="Record payment" onPress={submit} loading={action.loading} />
    </Sheet>
  );
}
