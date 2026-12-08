import React from 'react';
import { View } from 'react-native';
import { usePortfolio } from '../hooks/queries';
import type { AdminPermissions } from '../lib/types';
import { spacing } from '../theme';
import { ToggleRow } from './common';
import { Txt } from './ui';

export const ALL_PERMISSIONS: AdminPermissions = { canEditRentDeposit: true, canDeleteRecords: true, canExportBackup: true };

export function PermissionToggles({ value, onChange }: { value: AdminPermissions; onChange: (p: AdminPermissions) => void }) {
  return (
    <View style={{ gap: spacing.md }}>
      <Txt variant="label">Permissions</Txt>
      <ToggleRow label="Edit rent & deposit" value={value.canEditRentDeposit} onChange={(v) => onChange({ ...value, canEditRentDeposit: v })} />
      <ToggleRow label="Delete records" hint="Rooms, expenses and notices" value={value.canDeleteRecords} onChange={(v) => onChange({ ...value, canDeleteRecords: v })} />
      <ToggleRow label="Export backups" value={value.canExportBackup} onChange={(v) => onChange({ ...value, canExportBackup: v })} />
    </View>
  );
}

export function usePropertyOptions() {
  const portfolio = usePortfolio();
  return [
    { value: 0, label: 'Unassigned' },
    ...(portfolio.data ?? [])
      .filter((p) => p.status !== 'archived')
      .map((p) => ({ value: p.id, label: p.name, subtitle: p.admin_name ? `Current admin: ${p.admin_name} (will be replaced)` : p.city })),
  ];
}
