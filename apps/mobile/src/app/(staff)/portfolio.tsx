import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../auth/AuthContext';
import { PropertyFormSheet, SharingRentSheet } from '../../components/PropertySheets';
import { confirmAction, ErrorBanner } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Badge, Button, Card, Fab, Row, Txt } from '../../components/ui';
import { usePortfolio } from '../../hooks/queries';
import { useAction } from '../../hooks/useAction';
import { propertiesApi } from '../../lib/api';
import type { Property } from '../../lib/types';
import { spacing } from '../../theme';

export default function Portfolio() {
  const router = useRouter();
  const { setActivePropertyId, activeProperty, refreshProperties } = useAuth();
  const query = usePortfolio();
  const [editing, setEditing] = useState<Property | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [ratesFor, setRatesFor] = useState<Property | null>(null);

  const toggleArchive = useAction((p: Property) => (p.status === 'archived' ? propertiesApi.restore(p.id) : propertiesApi.archive(p.id)), {
    invalidate: [['properties']],
    success: (r) => r.message,
    onSuccess: () => {
      refreshProperties();
    },
  });

  return (
    <View style={{ flex: 1 }}>
      <QueryScreen
        query={query}
        header={<ErrorBanner message={toggleArchive.error} />}
        isEmpty={(d) => d.length === 0}
        empty={{ icon: 'business-outline', title: 'No properties yet', message: 'Tap + to add your first property.' }}
      >
        {(properties) => (
          <View style={{ gap: spacing.md }}>
            {properties.map((property) => {
              const archived = property.status === 'archived';
              return (
                <Card key={property.id} style={{ gap: spacing.sm, opacity: archived ? 0.8 : 1 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Txt variant="heading" style={{ flex: 1 }}>
                      {property.name}
                    </Txt>
                    {property.id === activeProperty?.id ? <Badge label="Managing" tone="info" /> : archived ? <Badge label="Archived" /> : null}
                  </Row>
                  <Txt variant="caption">{[property.address, property.city].filter(Boolean).join(', ') || 'No address'}</Txt>
                  <Txt variant="caption">
                    {property.room_count ?? 0} rooms · {property.active_tenants ?? 0} tenants · Admin: {property.admin_name ?? 'Unassigned'}
                  </Txt>
                  <Row style={{ flexWrap: 'wrap' }}>
                    <Button
                      small
                      title="Manage"
                      onPress={() => {
                        setActivePropertyId(property.id);
                        router.navigate('/dashboard');
                      }}
                    />
                    <Button small variant="secondary" title="Edit" onPress={() => { setEditing(property); setFormOpen(true); }} />
                    <Button small variant="secondary" title="Sharing rents" onPress={() => setRatesFor(property)} />
                    <Button
                      small
                      variant="ghost"
                      title={archived ? 'Restore' : 'Archive'}
                      onPress={() =>
                        confirmAction(
                          archived ? 'Restore property?' : 'Archive property?',
                          archived ? `${property.name} becomes editable again.` : `${property.name} becomes read-only for its admin and tenants.`,
                          archived ? 'Restore' : 'Archive',
                          () => toggleArchive.run(property),
                          !archived,
                        )
                      }
                    />
                  </Row>
                </Card>
              );
            })}
          </View>
        )}
      </QueryScreen>
      <Fab label="Add property" onPress={() => { setEditing(null); setFormOpen(true); }} />
      <PropertyFormSheet property={editing} visible={formOpen} onClose={() => setFormOpen(false)} />
      <SharingRentSheet property={ratesFor} onClose={() => setRatesFor(null)} />
    </View>
  );
}
