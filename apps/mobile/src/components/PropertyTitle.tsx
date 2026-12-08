import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../auth/AuthContext';
import { Sheet } from './Sheet';
import { Badge, ListRow, Txt } from './ui';
import { colors } from '../theme';

/** Header title for staff tabs; super admins can tap it to switch the property being managed. */
export function PropertyTitle() {
  const { user, properties, activeProperty, setActivePropertyId } = useAuth();
  const [open, setOpen] = useState(false);
  const canSwitch = user?.role === 'superadmin' && properties.length > 1;
  const name = activeProperty?.name ?? (user?.role === 'superadmin' ? 'Select a property' : 'No property assigned');

  return (
    <>
      <Pressable
        accessibilityRole={canSwitch ? 'button' : 'header'}
        accessibilityLabel={`Property ${name}`}
        disabled={!canSwitch}
        onPress={() => setOpen(true)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 240 }}
      >
        <Txt variant="heading" numberOfLines={1} style={{ fontSize: 17, flexShrink: 1 }}>
          {name}
        </Txt>
        {canSwitch ? <Ionicons name="chevron-down" size={16} color={colors.textMuted} /> : null}
      </Pressable>
      <Sheet visible={open} title="Switch property" onClose={() => setOpen(false)}>
        <View>
          {properties.map((property) => (
            <ListRow
              key={property.id}
              icon="business-outline"
              title={property.name}
              subtitle={property.city || property.address}
              right={
                property.id === activeProperty?.id ? (
                  <Ionicons name="checkmark-circle" size={22} color={colors.brand600} />
                ) : property.status === 'archived' ? (
                  <Badge label="Archived" />
                ) : undefined
              }
              onPress={() => {
                setActivePropertyId(property.id);
                setOpen(false);
              }}
            />
          ))}
        </View>
      </Sheet>
    </>
  );
}
