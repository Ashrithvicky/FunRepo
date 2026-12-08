import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { ArchivedNotice, NoProperty, useActiveProperty } from '../../components/StaffGate';
import { ErrorBanner, PriorityBadge, WorkStatusBadge } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Sheet } from '../../components/Sheet';
import { Button, Card, Chips, Field, Row, Screen, Txt } from '../../components/ui';
import { propertyKey, useComplaints } from '../../hooks/queries';
import { useAction } from '../../hooks/useAction';
import { useResetOnChange } from '../../hooks/useResetOnChange';
import { communicationsApi } from '../../lib/api';
import { formatDate, humanize } from '../../lib/format';
import type { Complaint, ComplaintStatus } from '../../lib/types';
import { spacing } from '../../theme';

type Filter = 'open' | 'resolved' | 'all';
const STATUSES: ComplaintStatus[] = ['pending', 'in_progress', 'resolved'];

export default function Complaints() {
  const { id, property, canWrite } = useActiveProperty();
  const [filter, setFilter] = useState<Filter>('open');
  const [selected, setSelected] = useState<Complaint | null>(null);
  const query = useComplaints(id);

  if (!id) {
    return (
      <Screen>
        <NoProperty />
      </Screen>
    );
  }

  const matches = (c: Complaint) => (filter === 'all' ? true : filter === 'open' ? c.status !== 'resolved' : c.status === 'resolved');

  return (
    <>
      <QueryScreen
        query={query}
        header={
          <View style={{ gap: spacing.md }}>
            {property?.status === 'archived' ? <ArchivedNotice /> : null}
            <Chips
              options={[
                { value: 'open', label: 'Open' },
                { value: 'resolved', label: 'Resolved' },
                { value: 'all', label: 'All' },
              ]}
              value={filter}
              onChange={setFilter}
            />
          </View>
        }
        isEmpty={(d) => d.filter(matches).length === 0}
        empty={{ icon: 'construct-outline', title: 'No tickets here', message: 'Tenant complaints will show up in this list.' }}
      >
        {(complaints) => (
          <View style={{ gap: spacing.md }}>
            {complaints.filter(matches).map((c) => (
              <Card key={c.id} onPress={() => setSelected(c)} style={{ gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="heading" style={{ flex: 1 }}>
                    {c.title}
                  </Txt>
                  <WorkStatusBadge status={c.status} />
                </Row>
                <Txt variant="muted" numberOfLines={2}>
                  {c.description}
                </Txt>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="caption">
                    {c.tenant_name} · Room {c.room_number ?? '-'} · {formatDate(c.created_at)}
                  </Txt>
                  <PriorityBadge priority={c.priority} />
                </Row>
              </Card>
            ))}
          </View>
        )}
      </QueryScreen>
      <ComplaintSheet complaint={selected} propertyId={id} canWrite={canWrite} onClose={() => setSelected(null)} />
    </>
  );
}

function ComplaintSheet({ complaint, propertyId, canWrite, onClose }: { complaint: Complaint | null; propertyId: number; canWrite: boolean; onClose: () => void }) {
  const [status, setStatus] = useState<ComplaintStatus>('pending');
  const [note, setNote] = useState('');

  useResetOnChange(complaint, (c) => {
    if (!c) return;
    setStatus(c.status);
    setNote(c.resolution_note ?? '');
  });

  const action = useAction(() => communicationsApi.updateComplaint(complaint!.id, status, note.trim()), {
    invalidate: [propertyKey(propertyId)],
    success: 'Ticket updated',
    onSuccess: onClose,
  });

  return (
    <Sheet visible={complaint !== null} title={complaint?.title ?? ''} onClose={onClose}>
      <ErrorBanner message={action.error} />
      {complaint ? (
        <>
          <Row style={{ flexWrap: 'wrap' }}>
            <PriorityBadge priority={complaint.priority} />
            <Txt variant="caption">
              {complaint.category} · {complaint.tenant_name} · Room {complaint.room_number ?? '-'} · {formatDate(complaint.created_at)}
            </Txt>
          </Row>
          <Txt>{complaint.description}</Txt>
          {complaint.tenant_phone ? <Button small variant="secondary" icon="call-outline" title={`Call ${complaint.tenant_name}`} onPress={() => Linking.openURL(`tel:${complaint.tenant_phone}`)} /> : null}
          {canWrite ? (
            <>
              <Chips options={STATUSES.map((s) => ({ value: s, label: humanize(s) }))} value={status} onChange={setStatus} />
              <Field label="Resolution note" value={note} onChangeText={setNote} multiline placeholder="Visible to the tenant" />
              <Button title="Update ticket" loading={action.loading} onPress={() => action.run()} />
            </>
          ) : (
            <WorkStatusBadge status={complaint.status} />
          )}
        </>
      ) : null}
    </Sheet>
  );
}
