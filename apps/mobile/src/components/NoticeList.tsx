import React from 'react';
import { View } from 'react-native';
import type { UseQueryResult } from '@tanstack/react-query';
import type { Notice } from '../lib/types';
import { formatDate } from '../lib/format';
import { spacing } from '../theme';
import { PriorityBadge } from './common';
import { QueryScreen } from './QueryScreen';
import { Button, Card, Row, Txt } from './ui';

export function NoticeList({ query, onDelete, header }: { query: UseQueryResult<Notice[]>; onDelete?: (notice: Notice) => void; header?: React.ReactNode }) {
  return (
    <QueryScreen
      query={query}
      header={header}
      isEmpty={(d) => d.length === 0}
      empty={{ icon: 'megaphone-outline', title: 'No notices yet', message: 'Announcements from management appear here.' }}
    >
      {(notices) => (
        <View style={{ gap: spacing.md }}>
          {notices.map((notice) => (
            <Card key={notice.id} style={{ gap: 6 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt variant="heading" style={{ flex: 1 }}>
                  {notice.title}
                </Txt>
                <PriorityBadge priority={notice.priority} />
              </Row>
              <Txt>{notice.message}</Txt>
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt variant="caption">{formatDate(notice.created_at)}</Txt>
                {onDelete ? <Button small variant="ghost" icon="trash-outline" title="Delete" onPress={() => onDelete(notice)} /> : null}
              </Row>
            </Card>
          ))}
        </View>
      )}
    </QueryScreen>
  );
}
