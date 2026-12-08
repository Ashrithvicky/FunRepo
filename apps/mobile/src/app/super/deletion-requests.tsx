import React, { useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { ErrorBanner } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Sheet } from '../../components/Sheet';
import { Badge, Button, Card, Field, Row, Txt } from '../../components/ui';
import { useAction } from '../../hooks/useAction';
import { useResetOnChange } from '../../hooks/useResetOnChange';
import { superAdminApi } from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { AccountDeletionReview } from '../../lib/types';
import { spacing, type Tone } from '../../theme';

const queryKey = ['superadmin', 'deletion-requests'] as const;
const tones: Record<AccountDeletionReview['status'], Tone> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
};

export default function DeletionRequests() {
  const query = useQuery({ queryKey, queryFn: superAdminApi.deletionRequests });
  const [review, setReview] = useState<{ request: AccountDeletionReview; decision: 'approve' | 'reject' } | null>(null);

  return (
    <>
      <QueryScreen query={query} isEmpty={(requests) => requests.length === 0} empty={{ icon: 'person-remove-outline', title: 'No deletion requests' }}>
        {(requests) => (
          <View style={{ gap: spacing.md }}>
            <Txt variant="muted">Decisions record a review only. No account or data is deleted.</Txt>
            {requests.map((request) => (
              <Card key={request.id} style={{ gap: spacing.sm }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="heading" style={{ flex: 1 }}>{request.user_name ?? 'Account no longer available'}</Txt>
                  <Badge label={request.status} tone={tones[request.status]} />
                </Row>
                <Txt variant="caption">{request.user_email ?? 'Unavailable'} · {request.user_role ?? 'Unavailable'}</Txt>
                <Txt variant="caption">Submitted {formatDate(request.created_at)}</Txt>
                {request.reason ? <Txt variant="muted">Reason: {request.reason}</Txt> : null}
                {request.review_note ? <Txt variant="caption">Review note: {request.review_note}</Txt> : null}
                {request.status === 'pending' ? (
                  <Row>
                    <Button style={{ flex: 1 }} small variant="secondary" title="Reject" onPress={() => setReview({ request, decision: 'reject' })} />
                    <Button style={{ flex: 1 }} small title="Approve" onPress={() => setReview({ request, decision: 'approve' })} />
                  </Row>
                ) : null}
              </Card>
            ))}
          </View>
        )}
      </QueryScreen>
      <ReviewSheet review={review} onClose={() => setReview(null)} />
    </>
  );
}

function ReviewSheet({ review, onClose }: {
  review: { request: AccountDeletionReview; decision: 'approve' | 'reject' } | null;
  onClose: () => void;
}) {
  const [note, setNote] = useState('');
  useResetOnChange(review, () => setNote(''));
  const action = useAction(
    () => superAdminApi.reviewDeletionRequest(review!.request.id, review!.decision, note.trim()),
    { invalidate: [queryKey], success: (result) => result.message, onSuccess: onClose },
  );
  return (
    <Sheet visible={review !== null} title={review?.decision === 'approve' ? 'Approve request' : 'Reject request'} onClose={onClose}>
      <ErrorBanner message={action.error} />
      <Txt variant="muted">This records a decision only. No account or data will be deleted.</Txt>
      <Field label="Review note (optional)" value={note} onChangeText={setNote} multiline maxLength={1000} />
      <Button title="Record decision" loading={action.loading} onPress={() => action.run()} />
    </Sheet>
  );
}
