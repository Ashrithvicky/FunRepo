import React, { useState } from 'react';
import { View } from 'react-native';
import { ArchivedNotice, NoProperty, useActiveProperty } from '../../components/StaffGate';
import { ErrorBanner, WorkStatusBadge } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Sheet } from '../../components/Sheet';
import { Button, Card, Field, Row, Screen, Txt } from '../../components/ui';
import { propertyKey, useStaffStayRequests } from '../../hooks/queries';
import { useAction } from '../../hooks/useAction';
import { useResetOnChange } from '../../hooks/useResetOnChange';
import { communicationsApi } from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { StaffStayRequest } from '../../lib/types';
import { spacing } from '../../theme';

export default function StayRequests() {
  const { id, property, canWrite } = useActiveProperty();
  const [selected, setSelected] = useState<StaffStayRequest | null>(null);
  const query = useStaffStayRequests(id);

  if (!id) return <Screen><NoProperty /></Screen>;

  return (
    <>
      <QueryScreen
        query={query}
        header={property?.status === 'archived' ? <ArchivedNotice /> : null}
        isEmpty={(requests) => requests.length === 0}
        empty={{ icon: 'clipboard-outline', title: 'No stay requests', message: 'Requests from tenants will appear here.' }}
      >
        {(requests) => (
          <View style={{ gap: spacing.md }}>
            {requests.map((request) => (
              <Card key={request.id} onPress={() => setSelected(request)} style={{ gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="heading" style={{ flex: 1 }}>{request.title}</Txt>
                  <WorkStatusBadge status={request.status} />
                </Row>
                <Txt variant="caption">
                  {request.tenant_name} · Room {request.room_number} · {request.request_type} · {formatDate(request.created_at)}
                </Txt>
              </Card>
            ))}
          </View>
        )}
      </QueryScreen>
      <ReviewSheet request={selected} propertyId={id} canWrite={canWrite} onClose={() => setSelected(null)} />
    </>
  );
}

function ReviewSheet({ request, propertyId, canWrite, onClose }: {
  request: StaffStayRequest | null;
  propertyId: number;
  canWrite: boolean;
  onClose: () => void;
}) {
  const [remark, setRemark] = useState('');
  const action = useAction(
    (decision: 'approve' | 'reject') => communicationsApi.reviewStayRequest(request!.id, decision, remark.trim()),
    { invalidate: [propertyKey(propertyId)], success: 'Stay request reviewed', onSuccess: onClose },
  );
  useResetOnChange(request, (next) => {
    setRemark(next?.admin_remark ?? '');
    action.reset();
  });
  const canReview = canWrite && (request?.status === 'pending' || request?.status === 'in_progress');

  return (
    <Sheet visible={request !== null} title={request?.title ?? ''} onClose={onClose}>
      <ErrorBanner message={action.error} />
      {request ? (
        <>
          <WorkStatusBadge status={request.status} />
          <Txt variant="caption">{request.tenant_name} · Room {request.room_number} · {request.request_type}</Txt>
          <Txt>{request.description}</Txt>
          {request.target_date ? <Txt variant="caption">Requested date: {formatDate(request.target_date)}</Txt> : null}
          {canReview ? (
            <>
              <Txt variant="caption">The decision does not change the tenant&apos;s room, bed or stay.</Txt>
              <Field label="Remark for tenant (optional)" value={remark} onChangeText={setRemark} maxLength={500} multiline />
              <Button title="Approve" loading={action.loading} onPress={() => action.run('approve')} />
              <Button title="Reject" variant="danger" disabled={action.loading} onPress={() => action.run('reject')} />
            </>
          ) : request.admin_remark ? <Txt>Remark: {request.admin_remark}</Txt> : null}
        </>
      ) : null}
    </Sheet>
  );
}
