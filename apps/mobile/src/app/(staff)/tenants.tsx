import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { ArchivedNotice, NoProperty, useActiveProperty } from '../../components/StaffGate';
import { TempPasswordSheet, TenantDetailSheet, TenantFormSheet } from '../../components/TenantSheets';
import { Avatar, Badge, Card, Chips, Fab, Field, ListRow, Screen, Txt } from '../../components/ui';
import { QueryScreen } from '../../components/QueryScreen';
import { propertyKey, useTenants } from '../../hooks/queries';
import { formatMoney } from '../../lib/format';
import type { Tenant } from '../../lib/types';
import { spacing } from '../../theme';

type Filter = 'active' | 'checkedout';

function useDebounced<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export default function Tenants() {
  const { id, property, canWrite } = useActiveProperty();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('active');
  const [search, setSearch] = useState('');
  const query = useTenants(id, filter, useDebounced(search).trim() || undefined);
  const [selected, setSelected] = useState<Tenant | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Tenant | null>(null);
  const [tempPassword, setTempPassword] = useState<{ name: string; password: string; loginHint?: string } | null>(null);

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
      <Field label="Search" value={search} onChangeText={setSearch} placeholder="Name, phone, room or ID" autoCapitalize="none" returnKeyType="search" />
      <Chips
        options={[
          { value: 'active', label: 'Active' },
          { value: 'checkedout', label: 'Checked out' },
        ]}
        value={filter}
        onChange={setFilter}
      />
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <QueryScreen
        query={query}
        header={header}
        isEmpty={(d) => d.length === 0}
        empty={{ icon: 'people-outline', title: search ? 'No matches' : filter === 'active' ? 'No active tenants' : 'No past tenants', message: search ? 'Try a different search.' : 'Tap + to add a tenant.' }}
      >
        {(tenants) => (
          <Card style={{ paddingVertical: spacing.xs }}>
            {tenants.map((tenant) => {
              const due = tenant.status === 'active' && (tenant.current_month_paid ?? 0) < tenant.rent;
              return (
                <ListRow
                  key={tenant.id}
                  title={tenant.name}
                  subtitle={`Room ${tenant.room_number ?? '-'} · Bed ${tenant.bed_number ?? '-'} · ${formatMoney(tenant.rent)}`}
                  onPress={() => setSelected(tenant)}
                  right={
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Avatar name={tenant.name} size={32} />
                      {tenant.status === 'active' ? <Badge label={due ? 'Due' : 'Paid'} tone={due ? 'warning' : 'success'} /> : <Txt variant="caption">Out</Txt>}
                    </View>
                  }
                />
              );
            })}
          </Card>
        )}
      </QueryScreen>

      {canWrite ? (
        <Fab
          label="Add tenant"
          onPress={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        />
      ) : null}

      <TenantDetailSheet
        tenant={selected}
        canWrite={canWrite}
        onClose={() => setSelected(null)}
        onEdit={(tenant) => {
          setSelected(null);
          setEditing(tenant);
          setFormOpen(true);
        }}
        onTempPassword={setTempPassword}
      />
      <TenantFormSheet
        propertyId={id}
        tenant={editing}
        visible={formOpen}
        onClose={() => setFormOpen(false)}
        onTempPassword={(info) => {
          setTempPassword(info);
          queryClient.invalidateQueries({ queryKey: propertyKey(id) });
        }}
      />
      <TempPasswordSheet info={tempPassword} onClose={() => setTempPassword(null)} />
    </View>
  );
}
