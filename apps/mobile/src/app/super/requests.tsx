import React, { useState } from 'react';
import { View } from 'react-native';
import { ALL_PERMISSIONS, PermissionToggles, usePropertyOptions } from '../../components/AdminBits';
import { ErrorBanner, Select } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Sheet } from '../../components/Sheet';
import { Badge, Button, Card, Field, Row, Txt } from '../../components/ui';
import { useSignupRequests } from '../../hooks/queries';
import { useAction } from '../../hooks/useAction';
import { useResetOnChange } from '../../hooks/useResetOnChange';
import { superAdminApi } from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { AdminPermissions, AdminSignupRequest } from '../../lib/types';
import { spacing, type Tone } from '../../theme';

const tones: Record<string, Tone> = { pending: 'warning', approved: 'success', rejected: 'danger' };
const invalidate = [['superadmin'], ['properties']];

export default function AdminRequests() {
  const query = useSignupRequests();
  const [approving, setApproving] = useState<AdminSignupRequest | null>(null);
  const [rejecting, setRejecting] = useState<AdminSignupRequest | null>(null);

  return (
    <>
      <QueryScreen
        query={query}
        isEmpty={(d) => d.length === 0}
        empty={{ icon: 'person-add-outline', title: 'No requests', message: 'Admin sign-up requests will appear here.' }}
      >
        {(requests) => (
          <View style={{ gap: spacing.md }}>
            {requests.map((r) => (
              <Card key={r.id} style={{ gap: spacing.sm }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="heading" style={{ flex: 1 }}>
                    {r.name}
                  </Txt>
                  <Badge label={r.status} tone={tones[r.status] ?? 'neutral'} />
                </Row>
                <Txt variant="caption">
                  {r.email} · {r.phone}
                </Txt>
                {r.requested_property_id ? <Txt variant="caption">Requested property: {r.requested_property_id}</Txt> : null}
                <Txt variant="caption">Submitted {formatDate(r.created_at)}</Txt>
                {r.status === 'approved' && r.assigned_property_name ? <Txt variant="caption">Assigned to {r.assigned_property_name}</Txt> : null}
                {r.reviewer_note ? <Txt variant="caption">Note: {r.reviewer_note}</Txt> : null}
                {r.status === 'pending' ? (
                  <Row>
                    <Button style={{ flex: 1 }} small variant="secondary" title="Reject" onPress={() => setRejecting(r)} />
                    <Button style={{ flex: 1 }} small title="Approve" onPress={() => setApproving(r)} />
                  </Row>
                ) : null}
              </Card>
            ))}
          </View>
        )}
      </QueryScreen>
      <ApproveSheet request={approving} onClose={() => setApproving(null)} />
      <RejectSheet request={rejecting} onClose={() => setRejecting(null)} />
    </>
  );
}

function ApproveSheet({ request, onClose }: { request: AdminSignupRequest | null; onClose: () => void }) {
  const propertyOptions = usePropertyOptions();
  const [propertyId, setPropertyId] = useState(0);
  const [permissions, setPermissions] = useState<AdminPermissions>(ALL_PERMISSIONS);

  useResetOnChange(request, () => {
    setPropertyId(0);
    setPermissions(ALL_PERMISSIONS);
  });

  const action = useAction(() => superAdminApi.approveRequest(request!.id, { propertyId: propertyId || null, permissions }), {
    invalidate,
    success: (r) => r.message,
    onSuccess: onClose,
  });

  return (
    <Sheet visible={request !== null} title={`Approve ${request?.name ?? ''}`} onClose={onClose}>
      <ErrorBanner message={action.error} />
      <Txt variant="muted">The applicant signs in with the password they chose when requesting access.</Txt>
      <Select label="Assign property" value={propertyId} options={propertyOptions} onChange={setPropertyId} />
      <PermissionToggles value={permissions} onChange={setPermissions} />
      <Button title="Approve as admin" loading={action.loading} onPress={() => action.run()} />
    </Sheet>
  );
}

function RejectSheet({ request, onClose }: { request: AdminSignupRequest | null; onClose: () => void }) {
  const [note, setNote] = useState('');
  useResetOnChange(request, () => setNote(''));
  const action = useAction(() => superAdminApi.rejectRequest(request!.id, note.trim() || undefined), { invalidate, success: 'Request rejected', onSuccess: onClose });
  return (
    <Sheet visible={request !== null} title={`Reject ${request?.name ?? ''}`} onClose={onClose}>
      <ErrorBanner message={action.error} />
      <Field label="Reviewer note (optional)" value={note} onChangeText={setNote} multiline maxLength={1000} />
      <Button title="Reject request" variant="danger" loading={action.loading} onPress={() => action.run()} />
    </Sheet>
  );
}
