import React, { useMemo, useState } from 'react';
import { Share, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { ArchivedNotice, NoProperty, useActiveProperty } from '../../components/StaffGate';
import { ErrorBanner } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Sheet } from '../../components/Sheet';
import { Badge, Button, Card, Chips, Field, Row, Screen, Txt } from '../../components/ui';
import { propertyKey, useRooms } from '../../hooks/queries';
import { useAction } from '../../hooks/useAction';
import { useResetOnChange } from '../../hooks/useResetOnChange';
import { onboardingApi } from '../../lib/api';
import { DateField } from '../../components/DateField';
import { formatDate } from '../../lib/format';
import type { NewTenantInvitation, TenantApplication, TenantInvitation } from '../../lib/types';
import { spacing, type Tone } from '../../theme';

type Tab = 'applications' | 'invitations';
const tones: Record<TenantApplication['status'], Tone> = { pending: 'warning', approved: 'success', rejected: 'danger' };

function invitationState(invitation: TenantInvitation): { label: string; tone: Tone } {
  if (invitation.revoked_at) return { label: 'Revoked', tone: 'danger' };
  if (invitation.consumed_at) return { label: 'Used', tone: 'success' };
  if (new Date(invitation.expires_at).getTime() <= Date.now()) return { label: 'Expired', tone: 'neutral' };
  return { label: 'Active', tone: 'warning' };
}

export default function Applications() {
  const { id, property, canWrite } = useActiveProperty();
  const [tab, setTab] = useState<Tab>('applications');
  if (!id) return <Screen><NoProperty /></Screen>;

  const header = (
    <View style={{ gap: spacing.md }}>
      {property?.status === 'archived' ? <ArchivedNotice /> : null}
      <Chips<Tab>
        value={tab}
        onChange={setTab}
        options={[{ value: 'applications', label: 'Applications' }, { value: 'invitations', label: 'Invitations' }]}
      />
    </View>
  );
  return tab === 'applications'
    ? <ApplicationList propertyId={id} canWrite={canWrite} header={header} />
    : <InvitationList propertyId={id} canWrite={canWrite} header={header} />;
}

function ApplicationList({ propertyId, canWrite, header }: { propertyId: number; canWrite: boolean; header: React.ReactNode }) {
  const key = [...propertyKey(propertyId), 'applications'] as const;
  const query = useQuery({ queryKey: key, queryFn: () => onboardingApi.applications(propertyId) });
  const [selected, setSelected] = useState<TenantApplication | null>(null);
  const current = query.data?.find((item) => item.id === selected?.id) ?? null;

  return (
    <>
      <QueryScreen
        query={query}
        header={header}
        isEmpty={(items) => items.length === 0}
        empty={{ icon: 'person-add-outline', title: 'No applications', message: 'Applications made with an invitation code appear here.' }}
      >
        {(items) => (
          <View style={{ gap: spacing.md }}>
            {items.map((item) => (
              <Card key={item.id} onPress={() => setSelected(item)} style={{ gap: 6 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="heading" style={{ flex: 1 }}>{item.name}</Txt>
                  <Badge label={item.status} tone={tones[item.status]} />
                </Row>
                <Txt variant="caption">{item.email} · {item.phone}</Txt>
                <Txt variant="caption">
                  Email {item.email_verified_at ? 'verified' : 'not verified'} · Identity {item.identity_verified_at ? 'verified' : 'not verified'}
                </Txt>
              </Card>
            ))}
          </View>
        )}
      </QueryScreen>
      <ReviewSheet application={current} propertyId={propertyId} canWrite={canWrite} invalidateKey={key} onClose={() => setSelected(null)} />
    </>
  );
}

function ReviewSheet({ application, propertyId, canWrite, invalidateKey, onClose }: {
  application: TenantApplication | null;
  propertyId: number;
  canWrite: boolean;
  invalidateKey: readonly unknown[];
  onClose: () => void;
}) {
  const rooms = useRooms(propertyId);
  const vacantBeds = useMemo(
    () => (rooms.data ?? []).flatMap((room) =>
      room.beds.filter((bed) => bed.status === 'vacant').map((bed) => ({ roomId: room.id, bedId: bed.id, rent: room.rent_per_bed, label: `Room ${room.room_number} · Bed ${bed.bed_number}` }))),
    [rooms.data],
  );
  const [bed, setBed] = useState('');
  const [rent, setRent] = useState('');
  const [deposit, setDeposit] = useState('0');
  const [joined, setJoined] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const options = { invalidate: [invalidateKey as never, propertyKey(propertyId) as never] };

  const verify = useAction(() => onboardingApi.verifyIdentity(propertyId, application!.id), { ...options, success: 'Identity marked as verified' });
  const approve = useAction(
    () => {
      const choice = vacantBeds.find((item) => String(item.bedId) === bed)!;
      return onboardingApi.approveApplication(propertyId, application!.id, {
        roomId: choice.roomId, bedId: choice.bedId, rent: Number(rent), deposit: Number(deposit) || 0, joinedDate: joined,
      });
    },
    { ...options, success: (result) => result.message, onSuccess: onClose },
  );
  const reject = useAction(() => onboardingApi.rejectApplication(propertyId, application!.id, note.trim()), { ...options, success: 'Application rejected', onSuccess: onClose });
  useResetOnChange(application?.id, () => {
    setBed(''); setRent(''); setDeposit('0'); setNote('');
    verify.reset(); approve.reset(); reject.reset();
  });

  const pending = application?.status === 'pending' && canWrite;
  const ready = Boolean(application?.email_verified_at && application?.identity_verified_at);
  const validForm = bed !== '' && Number(rent) >= 0 && rent !== '' && /^\d{4}-\d{2}-\d{2}$/.test(joined);

  return (
    <Sheet visible={application !== null} title={application?.name ?? ''} onClose={onClose}>
      <ErrorBanner message={verify.error ?? approve.error ?? reject.error} />
      {application ? (
        <>
          <Txt variant="caption">{application.email} · {application.phone}</Txt>
          <Txt variant="caption">{application.id_type}: {application.id_detail}</Txt>
          <Txt variant="caption">Applied {formatDate(application.created_at)}</Txt>
          {application.review_note ? <Txt>Note: {application.review_note}</Txt> : null}
          {pending ? (
            <>
              {!application.email_verified_at ? <Txt variant="muted">Waiting for the applicant to verify their email.</Txt> : null}
              {application.email_verified_at && !application.identity_verified_at ? (
                <>
                  <Txt variant="muted">Check the applicant&apos;s identity documents in person, then confirm.</Txt>
                  <Button title="Mark identity verified" loading={verify.loading} onPress={() => verify.run()} />
                </>
              ) : null}
              {ready ? (
                <>
                  <Txt variant="label">Assign a vacant bed</Txt>
                  {vacantBeds.length === 0 ? <Txt variant="muted">No vacant beds available.</Txt> : (
                    <Chips
                      value={bed}
                      onChange={(value) => {
                        setBed(value);
                        setRent(String(vacantBeds.find((item) => String(item.bedId) === value)?.rent ?? ''));
                      }}
                      options={vacantBeds.map((item) => ({ value: String(item.bedId), label: item.label }))}
                    />
                  )}
                  <Field label="Monthly rent (₹)" value={rent} onChangeText={setRent} keyboardType="numeric" />
                  <Field label="Deposit (₹)" value={deposit} onChangeText={setDeposit} keyboardType="numeric" />
                  <DateField label="Joining date" value={joined} onChange={setJoined} />
                  <Button title="Approve and assign bed" disabled={!validForm || reject.loading} loading={approve.loading} onPress={() => approve.run()} />
                </>
              ) : null}
              <Field label="Rejection note (optional)" value={note} onChangeText={setNote} multiline maxLength={1000} />
              <Button title="Reject" variant="danger" disabled={approve.loading} loading={reject.loading} onPress={() => reject.run()} />
            </>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

function InvitationList({ propertyId, canWrite, header }: { propertyId: number; canWrite: boolean; header: React.ReactNode }) {
  const key = [...propertyKey(propertyId), 'invitations'] as const;
  const query = useQuery({ queryKey: key, queryFn: () => onboardingApi.invitations(propertyId) });
  const [issued, setIssued] = useState<NewTenantInvitation | null>(null);
  const create = useAction(() => onboardingApi.createInvitation(propertyId), { invalidate: [key as never], onSuccess: setIssued });
  const revoke = useAction((id: number) => onboardingApi.revokeInvitation(propertyId, id), { invalidate: [key as never], success: 'Invitation revoked' });

  return (
    <>
      <QueryScreen
        query={query}
        header={(
          <View style={{ gap: spacing.md }}>
            {header}
            <ErrorBanner message={create.error ?? revoke.error} />
            {canWrite ? <Button title="Create invitation code" loading={create.loading} onPress={() => create.run()} /> : null}
            <Txt variant="muted">Codes work once and expire after seven days. Revoking a code does not affect applications already submitted.</Txt>
          </View>
        )}
        isEmpty={(items) => items.length === 0}
        empty={{ icon: 'ticket-outline', title: 'No invitations yet' }}
      >
        {(items) => (
          <View style={{ gap: spacing.md }}>
            {items.map((item) => {
              const state = invitationState(item);
              return (
                <Card key={item.id} style={{ gap: 6 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Txt variant="heading">Invitation #{item.id}</Txt>
                    <Badge label={state.label} tone={state.tone} />
                  </Row>
                  <Txt variant="caption">Created {formatDate(item.created_at)} · Expires {formatDate(item.expires_at)}</Txt>
                  {canWrite && state.label === 'Active' ? (
                    <Button small variant="secondary" title="Revoke" loading={revoke.loading} onPress={() => revoke.run(item.id)} />
                  ) : null}
                </Card>
              );
            })}
          </View>
        )}
      </QueryScreen>
      <Sheet visible={issued !== null} title="Invitation code" onClose={() => setIssued(null)}>
        <Txt variant="muted">This code is shown only once. Share it with the applicant now; it expires {issued ? formatDate(issued.expiresAt) : ''}.</Txt>
        <Card><Txt selectable>{issued?.code}</Txt></Card>
        <Button title="Share code" onPress={() => issued && Share.share({ message: `Your StayDesk invitation code: ${issued.code}` })} />
      </Sheet>
    </>
  );
}
