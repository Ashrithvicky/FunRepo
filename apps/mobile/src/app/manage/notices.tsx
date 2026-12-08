import React, { useState } from 'react';
import { View } from 'react-native';
import { ArchivedNotice, NoProperty, useActiveProperty } from '../../components/StaffGate';
import { ErrorBanner, confirmAction } from '../../components/common';
import { NoticeList } from '../../components/NoticeList';
import { Sheet } from '../../components/Sheet';
import { Button, Chips, Fab, Field, Screen } from '../../components/ui';
import { propertyKey, useNotices } from '../../hooks/queries';
import { useAction } from '../../hooks/useAction';
import { useResetOnChange } from '../../hooks/useResetOnChange';
import { communicationsApi } from '../../lib/api';
import { newIdempotencyKey } from '../../lib/api/client';
import type { Notice } from '../../lib/types';

const PRIORITIES = ['normal', 'high', 'urgent'];

export default function Notices() {
  const { id, property, canWrite, permissions, isSuper } = useActiveProperty();
  const query = useNotices(id);
  const [adding, setAdding] = useState(false);
  const canDelete = isSuper || permissions?.canDeleteRecords !== false;
  const remove = useAction((n: Notice) => communicationsApi.removeNotice(n.id), { invalidate: [propertyKey(id)], success: 'Notice deleted' });

  if (!id) {
    return (
      <Screen>
        <NoProperty />
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <NoticeList
        query={query}
        header={
          <>
            {property?.status === 'archived' ? <ArchivedNotice /> : null}
            <ErrorBanner message={remove.error} />
          </>
        }
        onDelete={
          canWrite && canDelete
            ? (notice) => confirmAction('Delete notice?', notice.title, 'Delete', () => remove.run(notice), true)
            : undefined
        }
      />
      {canWrite ? <Fab label="Post notice" onPress={() => setAdding(true)} /> : null}
      <PostNoticeSheet propertyId={id} visible={adding} onClose={() => setAdding(false)} />
    </View>
  );
}

function PostNoticeSheet({ propertyId, visible, onClose }: { propertyId: number; visible: boolean; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState('normal');
  const [touched, setTouched] = useState(false);
  const [key, setKey] = useState(newIdempotencyKey);

  useResetOnChange(visible, (open) => {
    if (!open) return;
    setTitle('');
    setMessage('');
    setPriority('normal');
    setTouched(false);
    setKey(newIdempotencyKey());
  });

  const action = useAction(() => communicationsApi.addNotice(propertyId, { title: title.trim(), message: message.trim(), priority }, key), {
    invalidate: [propertyKey(propertyId)],
    success: 'Notice posted',
    onSuccess: onClose,
  });
  const errors = { title: !title.trim() ? 'Enter a title' : null, message: !message.trim() ? 'Enter the announcement' : null };

  return (
    <Sheet visible={visible} title="Post notice" onClose={onClose}>
      <ErrorBanner message={action.error} />
      <Field label="Title" value={title} onChangeText={setTitle} error={touched ? errors.title : null} />
      <Field label="Message" value={message} onChangeText={setMessage} multiline error={touched ? errors.message : null} />
      <Chips options={PRIORITIES.map((p) => ({ value: p, label: p }))} value={priority} onChange={setPriority} />
      <Button
        title="Post to tenants"
        loading={action.loading}
        onPress={() => {
          setTouched(true);
          if (!errors.title && !errors.message) action.run();
        }}
      />
    </Sheet>
  );
}
