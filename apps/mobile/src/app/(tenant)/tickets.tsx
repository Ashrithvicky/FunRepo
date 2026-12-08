import React, { useState } from 'react';
import { View } from 'react-native';
import { ErrorBanner, PriorityBadge, WorkStatusBadge } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Sheet } from '../../components/Sheet';
import { Button, Card, Chips, Fab, Field, Row, Txt } from '../../components/ui';
import { useTenantComplaints } from '../../hooks/queries';
import { useAction } from '../../hooks/useAction';
import { useResetOnChange } from '../../hooks/useResetOnChange';
import { tenantPortalApi } from '../../lib/api';
import { newIdempotencyKey } from '../../lib/api/client';
import { formatDate } from '../../lib/format';
import type { Complaint } from '../../lib/types';
import { colors, spacing } from '../../theme';

const CATEGORIES = ['General', 'Plumbing', 'Electrical', 'Cleaning', 'Wi-Fi', 'Food', 'Furniture'];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

export default function Tickets() {
  const query = useTenantComplaints();
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Complaint | null>(null);

  return (
    <View style={{ flex: 1 }}>
      <QueryScreen
        query={query}
        isEmpty={(d) => d.length === 0}
        empty={{ icon: 'construct-outline', title: 'No tickets', message: 'Something broken? Tap + to raise a maintenance ticket.' }}
      >
        {(tickets) => (
          <View style={{ gap: spacing.md }}>
            {tickets.map((t) => (
              <Card key={t.id} onPress={() => setSelected(t)} style={{ gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="heading" style={{ flex: 1 }}>
                    {t.title}
                  </Txt>
                  <WorkStatusBadge status={t.status} />
                </Row>
                <Txt variant="muted" numberOfLines={2}>
                  {t.description}
                </Txt>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="caption">
                    {t.category} · {formatDate(t.created_at)}
                  </Txt>
                  <PriorityBadge priority={t.priority} />
                </Row>
              </Card>
            ))}
          </View>
        )}
      </QueryScreen>
      <Fab label="Raise ticket" onPress={() => setCreating(true)} />
      <NewTicketSheet visible={creating} onClose={() => setCreating(false)} />
      <Sheet visible={selected !== null} title={selected?.title ?? ''} onClose={() => setSelected(null)}>
        {selected ? (
          <>
            <Row style={{ flexWrap: 'wrap' }}>
              <WorkStatusBadge status={selected.status} />
              <PriorityBadge priority={selected.priority} />
            </Row>
            <Txt>{selected.description}</Txt>
            <Txt variant="caption">
              {selected.category} · Raised {formatDate(selected.created_at)}
            </Txt>
            {selected.resolution_note ? (
              <Card style={{ backgroundColor: colors.brand50 }}>
                <Txt variant="label">Management note</Txt>
                <Txt>{selected.resolution_note}</Txt>
              </Card>
            ) : null}
          </>
        ) : null}
      </Sheet>
    </View>
  );
}

function NewTicketSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('General');
  const [priority, setPriority] = useState('medium');
  const [touched, setTouched] = useState(false);
  const [key, setKey] = useState(newIdempotencyKey);

  useResetOnChange(visible, (open) => {
    if (!open) return;
    setTitle('');
    setDescription('');
    setCategory('General');
    setPriority('medium');
    setTouched(false);
    setKey(newIdempotencyKey());
  });

  const errors = { title: !title.trim() ? 'Give the problem a short title' : null, description: !description.trim() ? 'Describe the problem' : null };
  const action = useAction(() => tenantPortalApi.submitComplaint({ title: title.trim(), description: description.trim(), category, priority }, key), {
    invalidate: [['tenant', 'complaints']],
    success: 'Ticket raised',
    onSuccess: onClose,
  });

  return (
    <Sheet visible={visible} title="Raise a ticket" onClose={onClose}>
      <ErrorBanner message={action.error} />
      <Field label="Title" value={title} onChangeText={setTitle} error={touched ? errors.title : null} placeholder="e.g. Tap leaking in bathroom" />
      <Field label="Details" value={description} onChangeText={setDescription} multiline error={touched ? errors.description : null} />
      <View style={{ gap: 6 }}>
        <Txt variant="label">Category</Txt>
        <Chips options={CATEGORIES.map((c) => ({ value: c, label: c }))} value={category} onChange={setCategory} />
      </View>
      <View style={{ gap: 6 }}>
        <Txt variant="label">Priority</Txt>
        <Chips options={PRIORITIES.map((p) => ({ value: p, label: p }))} value={priority} onChange={setPriority} />
      </View>
      <Button
        title="Submit ticket"
        loading={action.loading}
        onPress={() => {
          setTouched(true);
          if (!errors.title && !errors.description) action.run();
        }}
      />
    </Sheet>
  );
}
