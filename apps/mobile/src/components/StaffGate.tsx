import React from 'react';
import { useAuth } from '../auth/AuthContext';
import { toneColors } from '../theme';
import { EmptyState, Card, Txt } from './ui';

export function useActiveProperty() {
  const { activeProperty, user } = useAuth();
  const archived = activeProperty?.status === 'archived';
  return {
    property: activeProperty,
    id: activeProperty?.id,
    // Admins cannot write to archived properties; super admins still can (see API.md §2.5).
    canWrite: Boolean(activeProperty) && (!archived || user?.role === 'superadmin'),
    isSuper: user?.role === 'superadmin',
    permissions: user?.permissions,
  };
}

export function NoProperty() {
  const { user } = useAuth();
  return (
    <EmptyState
      icon="business-outline"
      title="No property selected"
      message={
        user?.role === 'superadmin'
          ? 'Create a property in the Portfolio tab to get started.'
          : 'Your account is not assigned to a property yet. Contact your Super Admin.'
      }
    />
  );
}

export function ArchivedNotice() {
  return (
    <Card style={{ backgroundColor: toneColors.warning.bg }}>
      <Txt variant="label" style={{ color: toneColors.warning.fg }}>
        This property is archived. Data is read-only.
      </Txt>
    </Card>
  );
}
