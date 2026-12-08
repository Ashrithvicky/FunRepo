import React, { useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { propertyKey, useRooms } from '../hooks/queries';
import { useAction } from '../hooks/useAction';
import { useResetOnChange } from '../hooks/useResetOnChange';
import { tenantsApi } from '../lib/api';
import { formatDate, formatMoney, isIsoDate, todayIso } from '../lib/format';
import { DateField } from './DateField';
import type { Tenant } from '../lib/types';
import { colors, spacing } from '../theme';
import { CopyBox, ErrorBanner, Select, ToggleRow, confirmAction } from './common';
import { Sheet } from './Sheet';
import { Badge, Button, Card, Chips, Field, Row, Txt } from './ui';

const ID_TYPES = ['Aadhaar', 'PAN', 'Driving License', 'Voter ID', 'Passport', 'Not recorded'];
const phoneRule = /^[0-9+\-\s()]{7,20}$/;
const emailRule = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function TempPasswordSheet({ info, onClose }: { info: { name: string; password: string; loginHint?: string } | null; onClose: () => void }) {
  return (
    <Sheet visible={info !== null} title="Temporary password" onClose={onClose}>
      <Txt variant="muted">
        Share this with {info?.name} securely. It is shown only once and cannot be retrieved later.
      </Txt>
      {info ? <CopyBox label="Temporary password" value={info.password} /> : null}
      {info?.loginHint ? <Txt variant="caption">{info.loginHint}</Txt> : null}
      <Button title="Done" onPress={onClose} />
    </Sheet>
  );
}

interface FormState {
  name: string;
  phone: string;
  email: string;
  rent: string;
  deposit: string;
  idType: string;
  idDetail: string;
  emergencyName: string;
  emergencyPhone: string;
  shareContact: boolean;
  createPortalAccount: boolean;
  roomId: number | null;
  bedId: number | null;
  joinedDate: string;
}

const emptyForm: FormState = {
  name: '',
  phone: '',
  email: '',
  rent: '',
  deposit: '0',
  idType: 'Aadhaar',
  idDetail: '',
  emergencyName: '',
  emergencyPhone: '',
  shareContact: false,
  createPortalAccount: true,
  roomId: null,
  bedId: null,
  joinedDate: todayIso(),
};

const fromTenant = (t: Tenant): FormState => ({
  ...emptyForm,
  name: t.name,
  phone: t.phone,
  email: t.email ?? '',
  rent: String(t.rent),
  deposit: String(t.deposit ?? 0),
  idType: t.id_type || 'Not recorded',
  idDetail: t.id_detail ?? '',
  emergencyName: t.emergency_name ?? '',
  emergencyPhone: t.emergency_phone ?? '',
  shareContact: Boolean(t.share_contact),
});

const money = (value: string) => (/^\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : null);

export function TenantFormSheet({
  propertyId,
  tenant,
  presetRoomId,
  visible,
  onClose,
  onTempPassword,
}: {
  propertyId: number;
  tenant: Tenant | null;
  presetRoomId?: number;
  visible: boolean;
  onClose: () => void;
  onTempPassword: (info: { name: string; password: string; loginHint?: string }) => void;
}) {
  const { user } = useAuth();
  const editing = tenant !== null;
  const canEditMoney = user?.role === 'superadmin' || user?.permissions?.canEditRentDeposit !== false;
  const rooms = useRooms(visible && !editing ? propertyId : undefined);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [touched, setTouched] = useState(false);
  useResetOnChange(`${visible}:${tenant?.id ?? 'new'}:${presetRoomId ?? ''}`, () => {
    if (!visible) return;
    setForm(tenant ? fromTenant(tenant) : { ...emptyForm, joinedDate: todayIso(), roomId: presetRoomId ?? null });
    setTouched(false);
  });

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const roomOptions = useMemo(
    () =>
      (rooms.data ?? []).map((r) => ({
        value: r.id,
        label: `Room ${r.room_number}`,
        subtitle: `${r.vacant} vacant of ${r.capacity} · ${formatMoney(r.rent_per_bed)}/bed`,
        disabled: !r.beds.some((b) => b.status === 'vacant'),
      })),
    [rooms.data],
  );
  const room = rooms.data?.find((r) => r.id === form.roomId);
  const bedOptions = (room?.beds ?? []).map((b) => ({ value: b.id, label: `Bed ${b.bed_number}`, subtitle: b.status, disabled: b.status !== 'vacant' }));

  const rent = money(form.rent);
  const deposit = money(form.deposit);
  const errors = {
    name: !form.name.trim() ? 'Enter the tenant name' : null,
    phone: !phoneRule.test(form.phone.trim()) ? 'Enter a valid phone number' : null,
    email: form.email.trim() && !emailRule.test(form.email.trim()) ? 'Enter a valid email' : null,
    rent: rent === null ? 'Enter the monthly rent' : null,
    deposit: deposit === null ? 'Enter a deposit (0 if none)' : null,
    bed: !editing && (!form.roomId || !form.bedId) ? 'Choose a room and a vacant bed' : null,
    joined: !editing && !isIsoDate(form.joinedDate) ? 'Use YYYY-MM-DD' : null,
  };
  const valid = !Object.values(errors).some(Boolean);

  const action = useAction(
    async () => {
      const base = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || undefined,
        rent: rent!,
        deposit: deposit!,
        idType: form.idType,
        idDetail: form.idDetail.trim(),
        emergencyName: form.emergencyName.trim(),
        emergencyPhone: form.emergencyPhone.trim(),
        shareContact: form.shareContact,
      };
      if (tenant) {
        await tenantsApi.update(tenant.id, base);
        return null;
      }
      return tenantsApi.create(propertyId, { ...base, roomId: form.roomId!, bedId: form.bedId!, joinedDate: form.joinedDate, createPortalAccount: form.createPortalAccount });
    },
    {
      invalidate: [propertyKey(propertyId)],
      success: editing ? 'Tenant updated' : 'Tenant added',
      onSuccess: (result) => {
        onClose();
        if (result?.temporaryPassword) {
          onTempPassword({
            name: form.name.trim(),
            password: result.temporaryPassword,
            loginHint: `Login: ${form.email.trim() || form.phone.replace(/\D/g, '') + '@staydesk.in'}`,
          });
        }
      },
    },
  );

  const submit = () => {
    setTouched(true);
    if (valid) action.run();
  };
  const show = (key: keyof typeof errors) => (touched ? errors[key] : null);

  return (
    <Sheet visible={visible} title={editing ? 'Edit tenant' : 'Add tenant'} onClose={onClose}>
      <ErrorBanner message={action.error} />
      {!editing ? (
        <>
          <Select label="Room" value={form.roomId} options={roomOptions} placeholder={rooms.isPending ? 'Loading rooms…' : 'Choose a room'} onChange={(v) => setForm((f) => ({ ...f, roomId: v, bedId: null, rent: f.rent || String(rooms.data?.find((r) => r.id === v)?.rent_per_bed ?? '') }))} />
          <Select label="Bed" value={form.bedId} options={bedOptions} placeholder={room ? 'Choose a bed' : 'Choose a room first'} onChange={(v) => set('bedId', v)} />
          {show('bed') ? <Txt variant="caption" style={{ color: colors.danger }}>{errors.bed}</Txt> : null}
          <DateField label="Joined date" value={form.joinedDate} onChange={(v) => set('joinedDate', v)} error={show('joined')} />
        </>
      ) : null}
      <Field label="Full name" value={form.name} onChangeText={(v) => set('name', v)} error={show('name')} autoComplete="name" />
      <Field label="Phone" value={form.phone} onChangeText={(v) => set('phone', v)} error={show('phone')} keyboardType="phone-pad" />
      <Field label="Email (optional)" value={form.email} onChangeText={(v) => set('email', v)} error={show('email')} keyboardType="email-address" autoCapitalize="none" hint={editing ? undefined : 'Used as the tenant login. Without it a phone-based login is created.'} />
      <Row>
        <Field style={{ flex: 1 }} label="Monthly rent (₹)" value={form.rent} onChangeText={(v) => set('rent', v)} error={show('rent')} keyboardType="decimal-pad" editable={canEditMoney || !editing} />
        <Field style={{ flex: 1 }} label="Deposit (₹)" value={form.deposit} onChangeText={(v) => set('deposit', v)} error={show('deposit')} keyboardType="decimal-pad" editable={canEditMoney || !editing} />
      </Row>
      {!canEditMoney && editing ? <Txt variant="caption">Your account cannot change rent or deposit.</Txt> : null}
      <View style={{ gap: 6 }}>
        <Txt variant="label">ID proof</Txt>
        <Chips options={ID_TYPES.map((t) => ({ value: t, label: t }))} value={form.idType} onChange={(v) => set('idType', v)} />
      </View>
      <Field label="ID number" value={form.idDetail} onChangeText={(v) => set('idDetail', v)} autoCapitalize="characters" />
      <Field label="Emergency contact name" value={form.emergencyName} onChangeText={(v) => set('emergencyName', v)} />
      <Field label="Emergency contact phone" value={form.emergencyPhone} onChangeText={(v) => set('emergencyPhone', v)} keyboardType="phone-pad" />
      <ToggleRow label="Share phone with roommates" value={form.shareContact} onChange={(v) => set('shareContact', v)} />
      {!editing ? (
        <ToggleRow label="Create tenant app login" hint="A one-time temporary password is generated." value={form.createPortalAccount} onChange={(v) => set('createPortalAccount', v)} />
      ) : null}
      <Button title={editing ? 'Save changes' : 'Add tenant'} onPress={submit} loading={action.loading} />
    </Sheet>
  );
}

export function TenantDetailSheet({
  tenant,
  canWrite,
  onClose,
  onEdit,
  onTempPassword,
}: {
  tenant: Tenant | null;
  canWrite: boolean;
  onClose: () => void;
  onEdit: (tenant: Tenant) => void;
  onTempPassword: (info: { name: string; password: string }) => void;
}) {
  const [checkoutDate, setCheckoutDate] = useState(todayIso());
  const [checkingOut, setCheckingOut] = useState(false);
  const propertyId = tenant?.property_id ?? 0;
  const invalidate = [propertyKey(propertyId)];

  const checkout = useAction((date: string) => tenantsApi.checkout(tenant!.id, date), {
    invalidate,
    success: 'Tenant checked out',
    onSuccess: () => {
      setCheckingOut(false);
      onClose();
    },
  });
  const restore = useAction(() => tenantsApi.restore(tenant!.id), { invalidate, success: 'Tenant restored', onSuccess: onClose });
  const reset = useAction(() => tenantsApi.resetPassword(tenant!.id), {
    onSuccess: (r) => {
      onClose();
      onTempPassword({ name: tenant!.name, password: r.temporaryPassword });
    },
  });
  const error = checkout.error ?? restore.error ?? reset.error;

  useResetOnChange(tenant?.id, () => {
    setCheckingOut(false);
    setCheckoutDate(todayIso());
  });

  if (!tenant) return <Sheet visible={false} title="" onClose={onClose}>{null}</Sheet>;
  const active = tenant.status === 'active';
  const paid = tenant.current_month_paid ?? 0;

  return (
    <Sheet visible title={tenant.name} onClose={onClose}>
      <ErrorBanner message={error} />
      <Row style={{ flexWrap: 'wrap' }}>
        <Badge label={active ? 'Active' : 'Checked out'} tone={active ? 'success' : 'neutral'} />
        <Badge label={`Room ${tenant.room_number ?? '-'} · Bed ${tenant.bed_number ?? '-'}`} tone="info" />
      </Row>
      <Card style={{ gap: spacing.sm }}>
        <Detail label="Phone" value={tenant.phone} />
        <Detail label="Email" value={tenant.email || '-'} />
        <Detail label="Monthly rent" value={formatMoney(tenant.rent)} />
        <Detail label="Paid this month" value={formatMoney(paid)} />
        <Detail label="Deposit" value={formatMoney(tenant.deposit)} />
        <Detail label="Joined" value={formatDate(tenant.joined_date)} />
        {tenant.checkout_date ? <Detail label="Checked out" value={formatDate(tenant.checkout_date)} /> : null}
        <Detail label="ID" value={`${tenant.id_type || '-'} ${tenant.id_detail || ''}`.trim()} />
        <Detail label="Emergency" value={`${tenant.emergency_name || '-'} ${tenant.emergency_phone || ''}`.trim()} />
      </Card>
      <Row>
        <Button style={{ flex: 1 }} small variant="secondary" icon="call-outline" title="Call" onPress={() => Linking.openURL(`tel:${tenant.phone}`)} />
        <Button style={{ flex: 1 }} small variant="secondary" icon="logo-whatsapp" title="WhatsApp" onPress={() => Linking.openURL(`https://wa.me/${tenant.phone.replace(/\D/g, '').replace(/^(?!91)(\d{10})$/, '91$1')}`)} />
      </Row>
      {canWrite ? (
        checkingOut ? (
          <Card style={{ gap: spacing.md }}>
            <DateField label="Checkout date" value={checkoutDate} onChange={setCheckoutDate} error={isIsoDate(checkoutDate) ? null : 'Choose a date'} />
            <Row>
              <Button style={{ flex: 1 }} variant="secondary" title="Cancel" onPress={() => setCheckingOut(false)} />
              <Button style={{ flex: 1 }} variant="danger" title="Confirm" loading={checkout.loading} disabled={!isIsoDate(checkoutDate)} onPress={() => checkout.run(checkoutDate)} />
            </Row>
          </Card>
        ) : (
          <View style={{ gap: spacing.sm }}>
            <Button variant="secondary" icon="create-outline" title="Edit details" onPress={() => onEdit(tenant)} />
            <Button
              variant="secondary"
              icon="key-outline"
              title="Reset app password"
              loading={reset.loading}
              onPress={() => confirmAction('Reset password?', `${tenant.name} will be signed out on all devices and get a new temporary password.`, 'Reset', () => reset.run())}
            />
            {active ? (
              <Button variant="danger" icon="log-out-outline" title="Check out tenant" onPress={() => setCheckingOut(true)} />
            ) : (
              <Button icon="refresh-outline" title="Restore tenant" loading={restore.loading} onPress={() => confirmAction('Restore tenant?', 'The tenant returns to their original bed and regains app access.', 'Restore', () => restore.run())} />
            )}
          </View>
        )
      ) : null}
    </Sheet>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <Txt variant="caption">{label}</Txt>
      <Txt variant="body" style={{ flexShrink: 1, textAlign: 'right' }}>
        {value}
      </Txt>
    </Row>
  );
}
