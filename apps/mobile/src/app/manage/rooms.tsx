import React, { useState } from 'react';
import { View } from 'react-native';
import { ArchivedNotice, NoProperty, useActiveProperty } from '../../components/StaffGate';
import { ErrorBanner, ToggleRow, confirmAction } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Sheet } from '../../components/Sheet';
import { Badge, Button, Card, Chips, Fab, Field, Row, Screen, Txt } from '../../components/ui';
import { propertyKey, useRooms } from '../../hooks/queries';
import { useAction } from '../../hooks/useAction';
import { useResetOnChange } from '../../hooks/useResetOnChange';
import { roomsApi } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import type { Room } from '../../lib/types';
import { colors, radius, spacing, type Tone } from '../../theme';

const bedTone: Record<string, Tone> = { vacant: 'success', occupied: 'info', maintenance: 'warning' };
const ROOM_TYPES = ['Non-AC', 'AC'];

export default function Rooms() {
  const { id, property, canWrite, permissions, isSuper } = useActiveProperty();
  const query = useRooms(id);
  const [adding, setAdding] = useState(false);
  const canDelete = isSuper || permissions?.canDeleteRecords !== false;

  const remove = useAction((room: Room) => roomsApi.remove(room.id), { invalidate: [propertyKey(id)], success: 'Room deleted' });

  if (!id) {
    return (
      <Screen>
        <NoProperty />
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <QueryScreen
        query={query}
        header={
          <>
            {property?.status === 'archived' ? <ArchivedNotice /> : null}
            <ErrorBanner message={remove.error} />
          </>
        }
        isEmpty={(d) => d.length === 0}
        empty={{ icon: 'bed-outline', title: 'No rooms yet', message: 'Tap + to add your first room.' }}
      >
        {(rooms) => (
          <View style={{ gap: spacing.md }}>
            {rooms.map((room) => (
              <Card key={room.id} style={{ gap: spacing.sm }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="heading">Room {room.room_number}</Txt>
                  <Badge label={`${room.occupied}/${room.capacity} occupied`} tone={room.vacant === 0 ? 'neutral' : 'success'} />
                </Row>
                <Txt variant="caption">
                  Floor {room.floor} · {room.room_type} · {room.has_bathroom ? 'Attached bath' : 'Common bath'} · {formatMoney(room.rent_per_bed)}/bed
                </Txt>
                <Row style={{ flexWrap: 'wrap', gap: spacing.sm }}>
                  {room.beds.map((bed) => (
                    <View key={bed.id} style={{ borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.sm, minWidth: 84 }}>
                      <Txt variant="label">Bed {bed.bed_number}</Txt>
                      <Txt variant="caption" numberOfLines={1} style={{ maxWidth: 110 }}>
                        {bed.tenant_name ?? bed.status}
                      </Txt>
                      <Badge label={bed.status} tone={bedTone[bed.status] ?? 'neutral'} />
                    </View>
                  ))}
                </Row>
                {canWrite && canDelete ? (
                  <Button
                    small
                    variant="ghost"
                    icon="trash-outline"
                    title="Delete room"
                    onPress={() => confirmAction('Delete room?', `Room ${room.room_number} and its beds will be removed. Rooms with tenant history cannot be deleted.`, 'Delete', () => remove.run(room), true)}
                  />
                ) : null}
              </Card>
            ))}
          </View>
        )}
      </QueryScreen>
      {canWrite ? <Fab label="Add room" onPress={() => setAdding(true)} /> : null}
      <AddRoomSheet propertyId={id} visible={adding} onClose={() => setAdding(false)} />
    </View>
  );
}

function AddRoomSheet({ propertyId, visible, onClose }: { propertyId: number; visible: boolean; onClose: () => void }) {
  const [roomNumber, setRoomNumber] = useState('');
  const [floor, setFloor] = useState('1');
  const [capacity, setCapacity] = useState('2');
  const [rent, setRent] = useState('');
  const [roomType, setRoomType] = useState('Non-AC');
  const [bath, setBath] = useState(false);
  const [touched, setTouched] = useState(false);

  useResetOnChange(visible, (open) => {
    if (!open) return;
    setRoomNumber('');
    setFloor('1');
    setCapacity('2');
    setRent('');
    setRoomType('Non-AC');
    setBath(false);
    setTouched(false);
  });

  const cap = Number(capacity);
  const fl = Number(floor);
  const errors = {
    roomNumber: !roomNumber.trim() ? 'Enter a room number' : null,
    capacity: !Number.isInteger(cap) || cap < 1 || cap > 12 ? 'Beds must be 1–12' : null,
    floor: !Number.isInteger(fl) || fl < 0 || fl > 20 ? 'Floor must be 0–20' : null,
    rent: !/^\d+(\.\d+)?$/.test(rent.trim()) ? 'Enter rent per bed' : null,
  };

  const action = useAction(
    () => roomsApi.create(propertyId, { roomNumber: roomNumber.trim(), floor: fl, capacity: cap, rentPerBed: Number(rent), roomType, hasBathroom: bath }),
    { invalidate: [propertyKey(propertyId)], success: 'Room added', onSuccess: onClose },
  );

  return (
    <Sheet visible={visible} title="Add room" onClose={onClose}>
      <ErrorBanner message={action.error} />
      <Field label="Room number" value={roomNumber} onChangeText={setRoomNumber} error={touched ? errors.roomNumber : null} autoCapitalize="characters" />
      <Row>
        <Field style={{ flex: 1 }} label="Floor" value={floor} onChangeText={setFloor} keyboardType="number-pad" error={touched ? errors.floor : null} />
        <Field style={{ flex: 1 }} label="Beds" value={capacity} onChangeText={setCapacity} keyboardType="number-pad" error={touched ? errors.capacity : null} />
      </Row>
      <Field label="Rent per bed (₹)" value={rent} onChangeText={setRent} keyboardType="decimal-pad" error={touched ? errors.rent : null} />
      <Chips options={ROOM_TYPES.map((t) => ({ value: t, label: t }))} value={roomType} onChange={setRoomType} />
      <ToggleRow label="Attached bathroom" value={bath} onChange={setBath} />
      <Button
        title="Add room"
        loading={action.loading}
        onPress={() => {
          setTouched(true);
          if (!Object.values(errors).some(Boolean)) action.run();
        }}
      />
    </Sheet>
  );
}
