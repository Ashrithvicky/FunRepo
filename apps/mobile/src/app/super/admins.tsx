import React, { useState } from 'react';
import { View } from 'react-native';
import { ALL_PERMISSIONS, PermissionToggles, usePropertyOptions } from '../../components/AdminBits';
import { ErrorBanner, Select, confirmAction } from '../../components/common';
import { QueryScreen } from '../../components/QueryScreen';
import { Sheet } from '../../components/Sheet';
import { Badge, Button, Card, Fab, Field, Row, Txt } from '../../components/ui';
import { useAdmins } from '../../hooks/queries';
import { useAction } from '../../hooks/useAction';
import { useResetOnChange } from '../../hooks/useResetOnChange';
import { superAdminApi } from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { AdminAccount, AdminPermissions } from '../../lib/types';
import { spacing } from '../../theme';

const invalidate = [['superadmin'], ['properties']];

export default function Admins() {
  const query = useAdmins();
  const [editing, setEditing] = useState<AdminAccount | null>(null);
  const [creating, setCreating] = useState(false);
  const [resetting, setResetting] = useState<AdminAccount | null>(null);

  const toggle = useAction((a: AdminAccount) => superAdminApi.setAdminActive(a.id, !a.is_active), { invalidate, success: (r) => r.message });
  const remove = useAction((a: AdminAccount) => superAdminApi.removeAdmin(a.id), { invalidate, success: 'Admin removed' });

  return (
    <View style={{ flex: 1 }}>
      <QueryScreen
        query={query}
        header={<ErrorBanner message={toggle.error ?? remove.error} />}
        isEmpty={(d) => d.length === 0}
        empty={{ icon: 'shield-outline', title: 'No admins yet', message: 'Tap + to appoint a property admin.' }}
      >
        {(admins) => (
          <View style={{ gap: spacing.md }}>
            {admins.map((admin) => (
              <Card key={admin.id} style={{ gap: spacing.sm }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Txt variant="heading" style={{ flex: 1 }}>
                    {admin.name}
                  </Txt>
                  <Badge label={admin.is_active ? 'Active' : 'Suspended'} tone={admin.is_active ? 'success' : 'danger'} />
                </Row>
                <Txt variant="caption">
                  {admin.email}
                  {admin.phone ? ` · ${admin.phone}` : ''}
                </Txt>
                <Txt variant="caption">
                  Property: {admin.assigned_property_name ?? 'Unassigned'} · Added {formatDate(admin.created_at)}
                </Txt>
                <Row style={{ flexWrap: 'wrap' }}>
                  {!admin.permissions.canEditRentDeposit ? <Badge label="No rent edits" tone="warning" /> : null}
                  {!admin.permissions.canDeleteRecords ? <Badge label="No deletes" tone="warning" /> : null}
                  {!admin.permissions.canExportBackup ? <Badge label="No export" tone="warning" /> : null}
                </Row>
                <Row style={{ flexWrap: 'wrap' }}>
                  <Button small variant="secondary" title="Edit" onPress={() => setEditing(admin)} />
                  <Button small variant="secondary" title="Reset access" onPress={() => setResetting(admin)} />
                  <Button
                    small
                    variant="ghost"
                    title={admin.is_active ? 'Suspend' : 'Activate'}
                    onPress={() =>
                      confirmAction(
                        admin.is_active ? 'Suspend admin?' : 'Activate admin?',
                        admin.is_active ? `${admin.name} is signed out and removed from their property.` : `${admin.name} can sign in again (property must be re-assigned).`,
                        admin.is_active ? 'Suspend' : 'Activate',
                        () => toggle.run(admin),
                        admin.is_active,
                      )
                    }
                  />
                  <Button small variant="ghost" title="Remove" onPress={() => confirmAction('Remove admin?', `${admin.name}'s account is deleted. Property and tenant data stay intact.`, 'Remove', () => remove.run(admin), true)} />
                </Row>
              </Card>
            ))}
          </View>
        )}
      </QueryScreen>
      <Fab label="Appoint admin" onPress={() => setCreating(true)} />
      <AdminFormSheet admin={editing} visible={creating || editing !== null} onClose={() => { setCreating(false); setEditing(null); }} />
      <ResetAccessSheet admin={resetting} onClose={() => setResetting(null)} />
    </View>
  );
}

function AdminFormSheet({ admin, visible, onClose }: { admin: AdminAccount | null; visible: boolean; onClose: () => void }) {
  const propertyOptions = usePropertyOptions();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [propertyId, setPropertyId] = useState(0);
  const [permissions, setPermissions] = useState<AdminPermissions>(ALL_PERMISSIONS);
  const [touched, setTouched] = useState(false);

  useResetOnChange(`${visible}:${admin?.id ?? 'new'}`, () => {
    if (!visible) return;
    setTouched(false);
    setName(admin?.name ?? '');
    setEmail(admin?.email ?? '');
    setPhone(admin?.phone ?? '');
    setPassword('');
    setPropertyId(admin?.assigned_property_id ?? 0);
    setPermissions(admin?.permissions ?? ALL_PERMISSIONS);
  });

  const errors = {
    name: !name.trim() ? 'Enter a name' : null,
    email: !admin && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? 'Enter a valid email' : null,
    password: !admin && password.length < 6 ? 'At least 6 characters' : null,
  };

  const action = useAction(
    () =>
      admin
        ? superAdminApi.updateAdmin(admin.id, { name: name.trim(), phone: phone.trim(), propertyId: propertyId || null, permissions })
        : superAdminApi.createAdmin({ name: name.trim(), email: email.trim(), phone: phone.trim(), password, propertyId: propertyId || null, permissions }),
    { invalidate, success: admin ? 'Admin updated' : 'Admin appointed', onSuccess: onClose },
  );

  return (
    <Sheet visible={visible} title={admin ? 'Edit admin' : 'Appoint admin'} onClose={onClose}>
      <ErrorBanner message={action.error} />
      <Field label="Full name" value={name} onChangeText={setName} error={touched ? errors.name : null} />
      {!admin ? <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" error={touched ? errors.email : null} /> : null}
      <Field label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      {!admin ? <Field label="Initial password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" error={touched ? errors.password : null} /> : null}
      <Select label="Property" value={propertyId} options={propertyOptions} onChange={setPropertyId} />
      <PermissionToggles value={permissions} onChange={setPermissions} />
      <Button
        title={admin ? 'Save changes' : 'Appoint admin'}
        loading={action.loading}
        onPress={() => {
          setTouched(true);
          if (!Object.values(errors).some(Boolean)) action.run();
        }}
      />
    </Sheet>
  );
}

function ResetAccessSheet({ admin, onClose }: { admin: AdminAccount | null; onClose: () => void }) {
  const [password, setPassword] = useState('');
  useResetOnChange(admin, () => setPassword(''));
  const invalid = password.length > 0 && password.trim().length < 6;
  const action = useAction(() => superAdminApi.resetAdminAccess(admin!.id, password.trim() || undefined), { success: (r) => r.message, onSuccess: onClose });
  return (
    <Sheet visible={admin !== null} title={`Reset access · ${admin?.name ?? ''}`} onClose={onClose}>
      <ErrorBanner message={action.error} />
      <Txt variant="muted">Signs the admin out everywhere. Optionally set a new password (6+ characters); leave blank to only revoke sessions.</Txt>
      <Field label="New password (optional)" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" error={invalid ? 'At least 6 characters' : null} />
      <Button title="Reset access" variant="danger" loading={action.loading} disabled={invalid} onPress={() => action.run()} />
    </Sheet>
  );
}
