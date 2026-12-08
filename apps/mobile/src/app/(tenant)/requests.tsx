import React, { useState } from 'react';
import { View } from 'react-native';
import { ErrorBanner, WorkStatusBadge } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Sheet } from '../../components/Sheet';
import { Button, Card, Chips, Fab, Field, Row, Txt } from '../../components/ui';
import { useTenantRequests } from '../../hooks/queries';
import { useAction } from '../../hooks/useAction';
import { useResetOnChange } from '../../hooks/useResetOnChange';
import { tenantPortalApi } from '../../lib/api';
import { newIdempotencyKey } from '../../lib/api/client';
import { formatDate, isIsoDate } from '../../lib/format';
import { DateField } from '../../components/DateField';
import type { StayRequest, StayRequestType } from '../../lib/types';
import { colors, spacing } from '../../theme';

const TYPES: StayRequestType[] = ['Bed Change', 'Room Change', 'Visitor', 'Move Out'];

export default function Requests() {
  const query = useTenantRequests();
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<StayRequest | null>(null);

  return (
    <View style={{ flex: 1 }}>
      <QueryScreen
        query={query}
        isEmpty={(d) => d.length === 0}
        empty={{ icon: 'clipboard-outline', title: 'No requests', message: 'Ask for a bed change, visitor pass or move-out with +.' }}
      >
        {(requests) => (
          <View style={{ gap: spacing.md }}>
            {requests.map((r) => (
              <Card key={r.id} onPress={() => setSelected(r)} style={{ gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="heading" style={{ flex: 1 }}>
                    {r.title}
                  </Txt>
                  <WorkStatusBadge status={r.status} />
                </Row>
                <Txt variant="caption">
                  {r.request_type} · {formatDate(r.created_at)}
                  {r.target_date ? ` · for ${formatDate(r.target_date)}` : ''}
                </Txt>
              </Card>
            ))}
          </View>
        )}
      </QueryScreen>
      <Fab label="New request" onPress={() => setCreating(true)} />
      <NewRequestSheet visible={creating} onClose={() => setCreating(false)} />
      <Sheet visible={selected !== null} title={selected?.title ?? ''} onClose={() => setSelected(null)}>
        {selected ? (
          <>
            <WorkStatusBadge status={selected.status} />
            <Txt>{selected.description}</Txt>
            <Txt variant="caption">
              {selected.request_type} · {formatDate(selected.created_at)}
            </Txt>
            {selected.admin_remark ? (
              <Card style={{ backgroundColor: colors.brand50 }}>
                <Txt variant="label">Admin remark</Txt>
                <Txt>{selected.admin_remark}</Txt>
              </Card>
            ) : null}
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

function NewRequestSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [type, setType] = useState<StayRequestType>('Bed Change');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [touched, setTouched] = useState(false);
  const [key, setKey] = useState(newIdempotencyKey);

  useResetOnChange(visible, (open) => {
    if (!open) return;
    setType('Bed Change');
    setTitle('');
    setDescription('');
    setTargetDate('');
    setTouched(false);
    setKey(newIdempotencyKey());
  });

  const errors = {
    title: !title.trim() ? 'Enter a short title' : null,
    description: !description.trim() ? 'Add some details' : null,
    date: targetDate.trim() && !isIsoDate(targetDate.trim()) ? 'Use YYYY-MM-DD' : null,
  };
  const action = useAction(
    () => tenantPortalApi.submitRequest({ request_type: type, title: title.trim(), description: description.trim(), target_date: targetDate.trim() || undefined }, key),
    { invalidate: [['tenant', 'requests']], success: 'Request submitted', onSuccess: onClose },
  );

  return (
    <Sheet visible={visible} title="New request" onClose={onClose}>
      <ErrorBanner message={action.error} />
      <Chips options={TYPES.map((t) => ({ value: t, label: t }))} value={type} onChange={setType} />
      <Field label="Title" value={title} onChangeText={setTitle} error={touched ? errors.title : null} />
      <Field label="Details" value={description} onChangeText={setDescription} multiline error={touched ? errors.description : null} />
      <DateField label="Needed by" optional value={targetDate} onChange={setTargetDate} error={touched ? errors.date : null} />
      <Button
        title="Submit request"
        loading={action.loading}
        onPress={() => {
          setTouched(true);
          if (!Object.values(errors).some(Boolean)) action.run();
        }}
      />
    </Sheet>
  );
}
