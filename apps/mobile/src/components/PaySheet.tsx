import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { ErrorBanner, CopyBox, PeriodPicker } from './common';
import { Sheet } from './Sheet';
import { Button, Chips, Field, Txt } from './ui';
import { useAction } from '../hooks/useAction';
import { useResetOnChange } from '../hooks/useResetOnChange';
import { tenantPortalApi } from '../lib/api';
import { newIdempotencyKey } from '../lib/api/client';
import { currentPeriod, formatMoney, parseAmount } from '../lib/format';
import type { PaymentMethod, TenantStay } from '../lib/types';
import { spacing } from '../theme';

const METHODS: PaymentMethod[] = ['UPI', 'Bank transfer', 'Cash', 'Cheque', 'Other'];

export function PaySheet({ stay, visible, onClose }: { stay: TenantStay | undefined; visible: boolean; onClose: () => void }) {
  const [period, setPeriod] = useState(currentPeriod());
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [ref, setRef] = useState('');
  const [touched, setTouched] = useState(false);
  const [key, setKey] = useState(newIdempotencyKey);

  useResetOnChange(visible, (open) => {
    if (!open) return;
    setPeriod(currentPeriod());
    setAmount(stay && stay.currentMonthDue > 0 ? String(stay.currentMonthDue) : '');
    setMethod('UPI');
    setRef('');
    setTouched(false);
    setKey(newIdempotencyKey());
  });

  const parsed = parseAmount(amount);
  const errors = {
    amount: parsed === null ? 'Enter the amount you paid (max 2 decimals)' : null,
    ref: ref.trim().length < 3 ? 'Enter the UTR / transaction reference (min 3 characters)' : null,
  };

  const action = useAction(() => tenantPortalApi.submitPayment({ amount: parsed!, ref: ref.trim(), method, period }, key), {
    invalidate: [['tenant']],
    success: 'Payment submitted for verification',
    onSuccess: onClose,
  });

  const upi = stay?.property_upi_id;
  const upiLink = upi && parsed ? `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(stay?.property_name ?? 'StayDesk')}&am=${parsed}&cu=INR&tn=${encodeURIComponent(`Rent ${period}`)}` : null;

  return (
    <Sheet visible={visible} title="Pay rent" onClose={onClose}>
      <ErrorBanner message={action.error} />
      <Txt variant="muted">
        Pay your property, then enter the UTR here. Your admin verifies it and a receipt is issued. Monthly rent: {formatMoney(stay?.rent)}.
      </Txt>
      {upi ? <CopyBox label="UPI ID" value={upi} /> : null}
      {stay?.property_bank_account_number ? (
        <View style={{ gap: spacing.sm }}>
          <CopyBox label={`Account · ${stay.property_bank_account_name ?? ''}`} value={stay.property_bank_account_number} />
          {stay.property_bank_ifsc ? <CopyBox label="IFSC" value={stay.property_bank_ifsc} /> : null}
        </View>
      ) : null}
      {!upi && !stay?.property_bank_account_number ? <Txt variant="caption">Your property has not added payment details. Pay in cash or ask your admin.</Txt> : null}
      <View style={{ gap: 6 }}>
        <Txt variant="label">Paying for</Txt>
        <PeriodPicker value={period} onChange={setPeriod} />
      </View>
      <Field label="Amount paid (₹)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" error={touched ? errors.amount : null} />
      {upiLink ? <Button variant="secondary" icon="phone-portrait-outline" title="Open UPI app" onPress={() => Linking.openURL(upiLink)} /> : null}
      <View style={{ gap: 6 }}>
        <Txt variant="label">Payment method</Txt>
        <Chips options={METHODS.map((m) => ({ value: m, label: m }))} value={method} onChange={setMethod} />
      </View>
      <Field label="UTR / reference no." value={ref} onChangeText={setRef} autoCapitalize="characters" error={touched ? errors.ref : null} />
      <Button
        title="Submit for verification"
        loading={action.loading}
        onPress={() => {
          setTouched(true);
          if (!errors.amount && !errors.ref) action.run();
        }}
      />
    </Sheet>
  );
}
