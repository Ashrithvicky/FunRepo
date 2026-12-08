import React, { useState } from 'react';
import { View } from 'react-native';
import { useAuth } from '../auth/AuthContext';
import { useAdmins } from '../hooks/queries';
import { useAction } from '../hooks/useAction';
import { useResetOnChange } from '../hooks/useResetOnChange';
import { propertiesApi } from '../lib/api';
import type { Property, PropertyInput } from '../lib/types';
import { colors, spacing } from '../theme';
import { ErrorBanner, Select } from './common';
import { Sheet } from './Sheet';
import { Button, Field, Row, Txt } from './ui';
import { useQuery } from '@tanstack/react-query';

const blank = { name: '', address: '', city: '', phone: '', email: '', upi_id: '', bank_account_name: '', bank_account_number: '', bank_ifsc: '' };

export function PropertyFormSheet({ property, visible, onClose }: { property: Property | null; visible: boolean; onClose: () => void }) {
  const { refreshProperties } = useAuth();
  const admins = useAdmins();
  const [form, setForm] = useState(blank);
  const [adminId, setAdminId] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);

  useResetOnChange(`${visible}:${property?.id ?? 'new'}`, () => {
    if (!visible) return;
    setTouched(false);
    setAdminId(property?.admin_id ?? null);
    setForm(
      property
        ? {
            name: property.name,
            address: property.address ?? '',
            city: property.city ?? '',
            phone: property.phone ?? '',
            email: property.email ?? '',
            upi_id: property.upi_id ?? '',
            bank_account_name: property.bank_account_name ?? '',
            bank_account_number: property.bank_account_number ?? '',
            bank_ifsc: property.bank_ifsc ?? '',
          }
        : blank,
    );
  });

  const set = (key: keyof typeof blank) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const nameError = !form.name.trim() ? 'Enter a property name' : null;

  const action = useAction(
    () => {
      const data: PropertyInput = { ...form, name: form.name.trim(), adminId };
      return property ? propertiesApi.update(property.id, data) : propertiesApi.create(data);
    },
    {
      invalidate: [['properties'], ['superadmin', 'admins']],
      success: property ? 'Property updated' : 'Property created',
      onSuccess: () => {
        refreshProperties();
        onClose();
      },
    },
  );

  const adminOptions = [
    { value: 0, label: 'Unassigned' },
    ...(admins.data ?? [])
      .filter((a) => a.is_active)
      .map((a) => ({
        value: a.id,
        label: a.name,
        subtitle: a.assigned_property_name && a.assigned_property_id !== property?.id ? `Currently at ${a.assigned_property_name} (will move)` : a.email,
      })),
  ];

  return (
    <Sheet visible={visible} title={property ? 'Edit property' : 'Add property'} onClose={onClose}>
      <ErrorBanner message={action.error} />
      <Field label="Property name" value={form.name} onChangeText={set('name')} error={touched ? nameError : null} />
      <Field label="Address" value={form.address} onChangeText={set('address')} />
      <Field label="City" value={form.city} onChangeText={set('city')} />
      <Field label="Contact phone" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
      <Field label="Contact email" value={form.email} onChangeText={set('email')} keyboardType="email-address" autoCapitalize="none" />
      <Txt variant="heading">Rent collection details</Txt>
      <Field label="UPI ID" value={form.upi_id} onChangeText={set('upi_id')} autoCapitalize="none" placeholder="name@bank" />
      <Field label="Bank account name" value={form.bank_account_name} onChangeText={set('bank_account_name')} />
      <Field label="Bank account number" value={form.bank_account_number} onChangeText={set('bank_account_number')} keyboardType="number-pad" />
      <Field label="IFSC" value={form.bank_ifsc} onChangeText={set('bank_ifsc')} autoCapitalize="characters" />
      <Select label="Property admin" value={adminId ?? 0} options={adminOptions} onChange={(v) => setAdminId(v === 0 ? null : v)} />
      <Button
        title={property ? 'Save changes' : 'Create property'}
        loading={action.loading}
        onPress={() => {
          setTouched(true);
          if (!nameError) action.run();
        }}
      />
    </Sheet>
  );
}

export function SharingRentSheet({ property, onClose }: { property: Property | null; onClose: () => void }) {
  const query = useQuery({
    queryKey: ['properties', property?.id, 'sharing-rents'],
    queryFn: () => propertiesApi.sharingRents(property!.id),
    enabled: property !== null,
  });
  const [rows, setRows] = useState<{ capacity: number; rent: string; rooms: number }[]>([]);
  const [newCapacity, setNewCapacity] = useState('');

  useResetOnChange(query.data, (data) => {
    if (data) setRows(data.map((r) => ({ capacity: r.capacity, rent: String(r.rent_per_bed), rooms: r.room_count })));
  });

  const rentsValid = rows.every((r) => /^\d+(\.\d+)?$/.test(r.rent.trim()));
  const action = useAction(() => propertiesApi.updateSharingRents(property!.id, rows.map((r) => ({ capacity: r.capacity, rentPerBed: Number(r.rent) }))), {
    invalidate: [['properties']],
    success: (r) => r.message,
    onSuccess: onClose,
  });

  const addCapacity = () => {
    const capacity = Number(newCapacity);
    if (Number.isInteger(capacity) && capacity >= 1 && capacity <= 12 && !rows.some((r) => r.capacity === capacity)) {
      setRows((current) => [...current, { capacity, rent: '', rooms: 0 }].sort((a, b) => a.capacity - b.capacity));
      setNewCapacity('');
    }
  };

  return (
    <Sheet visible={property !== null} title={`Sharing rents · ${property?.name ?? ''}`} onClose={onClose}>
      <ErrorBanner message={action.error} />
      <Txt variant="muted">Updating a rate changes rent per bed on all existing rooms of that sharing type. Current tenants&apos; rent is unchanged.</Txt>
      {query.isPending && property ? <Txt variant="muted">Loading…</Txt> : null}
      {rows.map((row) => (
        <Field
          key={row.capacity}
          label={`${row.capacity}-sharing (${row.rooms} rooms) · ₹ per bed`}
          value={row.rent}
          keyboardType="decimal-pad"
          onChangeText={(v) => setRows((current) => current.map((r) => (r.capacity === row.capacity ? { ...r, rent: v } : r)))}
          error={row.rent.trim() && !/^\d+(\.\d+)?$/.test(row.rent.trim()) ? 'Enter a valid amount' : null}
        />
      ))}
      <Row style={{ alignItems: 'flex-end' }}>
        <Field style={{ flex: 1 }} label="Add sharing type (1–12 beds)" value={newCapacity} onChangeText={setNewCapacity} keyboardType="number-pad" />
        <Button small variant="secondary" title="Add" onPress={addCapacity} style={{ marginBottom: 2 }} />
      </Row>
      <View style={{ height: spacing.sm }} />
      <Button title="Save rates" loading={action.loading} disabled={!rentsValid || rows.some((r) => !r.rent.trim())} onPress={() => action.run()} />
      <Txt variant="caption" style={{ color: colors.textMuted }}>All rates must be filled in before saving.</Txt>
    </Sheet>
  );
}
