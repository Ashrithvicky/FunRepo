import React, { useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { ErrorBanner, confirmAction } from '../components/common';
import { SettingsCard } from '../components/SettingsCard';
import { Avatar, Badge, Button, Card, Field, Row, Screen, Txt } from '../components/ui';
import { errorMessage, useAction } from '../hooks/useAction';
import { authApi } from '../lib/api';
import { formatDate } from '../lib/format';
import { spacing } from '../theme';
import { profileUpdateSchema } from '@staydesk/shared/schemas';

const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,128}$/;
const roleLabel = { superadmin: 'Super Admin', admin: 'Property Admin', tenant: 'Tenant' } as const;

export default function Profile() {
  const { user, updateProfile, signOut, signOutAll } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [profileTouched, setProfileTouched] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [touched, setTouched] = useState(false);
  const [deletionReason, setDeletionReason] = useState('');
  const deletionKey = ['account-deletion', user?.id] as const;
  const deletionRequests = useQuery({
    queryKey: deletionKey,
    queryFn: authApi.deletionRequests,
    enabled: user?.role === 'tenant' || user?.role === 'admin',
  });
  const submitDeletion = useAction(() => authApi.requestDeletion(deletionReason.trim()), {
    invalidate: [deletionKey],
    success: (result) => result.message,
    onSuccess: () => setDeletionReason(''),
  });

  const change = useAction(() => authApi.changePassword(current, next), {
    success: 'Password updated. Other devices were signed out.',
    onSuccess: () => {
      setCurrent('');
      setNext('');
      setConfirm('');
      setTouched(false);
    },
  });
  const logout = useAction(signOut);
  const logoutAll = useAction(signOutAll);
  const saveProfile = useAction(() => updateProfile(name.trim(), phone.trim()), {
    success: 'Profile updated',
    onSuccess: () => setProfileTouched(false),
  });

  const errors = {
    current: !current ? 'Enter your current password' : null,
    next: !PASSWORD_RULE.test(next) ? 'Use 8+ characters with at least one letter and one number' : next === current ? 'Must differ from the current password' : null,
    confirm: confirm !== next ? 'Passwords do not match' : null,
  };

  if (!user) return null;

  return (
    <Screen>
      <Card style={{ gap: spacing.sm }}>
        <Row>
          <Avatar name={user.name} size={56} />
          <View style={{ flex: 1, gap: 4 }}>
            <Txt variant="heading">{user.name}</Txt>
            <Txt variant="caption">{user.email}</Txt>
            {user.phone ? <Txt variant="caption">{user.phone}</Txt> : null}
          </View>
        </Row>
        <Badge label={roleLabel[user.role]} tone="info" />
      </Card>

      <SettingsCard />

      <Card style={{ gap: spacing.md }}>
        <Txt variant="heading">Edit profile</Txt>
        <ErrorBanner message={saveProfile.error} />
        <Field label="Name" value={name} onChangeText={setName} maxLength={120} error={profileTouched && !name.trim() ? 'Enter your name' : null} />
        <Field label="Phone" value={phone} onChangeText={setPhone} maxLength={30} keyboardType="phone-pad" error={profileTouched && !phone.trim() ? 'Enter your phone number' : null} />
        <Txt variant="caption">Email changes are not available yet.</Txt>
        <Button
          title="Save profile"
          loading={saveProfile.loading}
          onPress={() => {
            setProfileTouched(true);
            if (profileUpdateSchema.safeParse({ name, phone }).success) saveProfile.run();
          }}
        />
      </Card>

      <Card style={{ gap: spacing.lg }}>
        <Txt variant="heading">Change password</Txt>
        <ErrorBanner message={change.error} />
        <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" error={touched ? errors.current : null} autoComplete="current-password" />
        <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoCapitalize="none" error={touched ? errors.next : null} autoComplete="new-password" />
        <Field label="Confirm new password" value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" error={touched ? errors.confirm : null} />
        <Button
          title="Update password"
          loading={change.loading}
          onPress={() => {
            setTouched(true);
            if (!Object.values(errors).some(Boolean)) change.run();
          }}
        />
      </Card>

      {user.role !== 'superadmin' ? (
        <Card style={{ gap: spacing.md }}>
          <Txt variant="heading">Request account deletion</Txt>
          <Txt variant="muted">A Super Admin will review your request. Submitting or approving it does not delete your account or data.</Txt>
          {deletionRequests.isError ? <ErrorBanner message={errorMessage(deletionRequests.error)} /> : null}
          <ErrorBanner message={submitDeletion.error} />
          {deletionRequests.data?.map((request) => (
            <View key={request.id} style={{ gap: 4 }}>
              <Txt variant="caption">Submitted {formatDate(request.created_at)} · {request.status}</Txt>
              {request.review_note ? <Txt variant="caption">Review note: {request.review_note}</Txt> : null}
            </View>
          ))}
          <Field label="Reason (optional)" value={deletionReason} onChangeText={setDeletionReason} multiline maxLength={1000} />
          <Button
            title={deletionRequests.data?.some((request) => request.status === 'pending') ? 'Request pending' : 'Request review'}
            variant="secondary"
            loading={submitDeletion.loading}
            disabled={!deletionRequests.isSuccess || deletionRequests.data.some((request) => request.status === 'pending')}
            onPress={() => confirmAction('Request review?', 'Your account and data will not be deleted automatically.', 'Submit request', () => submitDeletion.run())}
          />
          {deletionRequests.isError ? <Button title="Retry loading requests" variant="ghost" onPress={() => deletionRequests.refetch()} /> : null}
        </Card>
      ) : null}

      <Card style={{ gap: spacing.md }}>
        <ErrorBanner message={logout.error ?? logoutAll.error} />
        <Button title="Sign out" variant="secondary" icon="log-out-outline" loading={logout.loading} onPress={() => logout.run()} />
        <Button
          title="Sign out of all devices"
          variant="ghost"
          loading={logoutAll.loading}
          onPress={() => confirmAction('Sign out everywhere?', 'Every device signed in to your account will be signed out.', 'Sign out all', () => logoutAll.run(), true)}
        />
      </Card>
    </Screen>
  );
}
