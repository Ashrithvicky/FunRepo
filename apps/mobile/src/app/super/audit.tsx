import React from 'react';
import { View } from 'react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ErrorState, EmptyState, Button, Card, Row, Screen, SkeletonList, Txt } from '../../components/ui';
import { errorMessage } from '../../hooks/useAction';
import { superAdminApi } from '../../lib/api';
import { formatDate, humanize } from '../../lib/format';
import { spacing } from '../../theme';

export default function AuditLog() {
  const query = useInfiniteQuery({
    queryKey: ['superadmin', 'audit'],
    queryFn: ({ pageParam }) => superAdminApi.auditLogs({ limit: 50, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const entries = query.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Screen refreshing={query.isRefetching && !query.isFetchingNextPage} onRefresh={() => query.refetch()}>
      {query.isPending ? (
        <SkeletonList />
      ) : query.isError && entries.length === 0 ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      ) : entries.length === 0 ? (
        <EmptyState icon="list-outline" title="No activity yet" />
      ) : (
        <View style={{ gap: spacing.md }}>
          {entries.map((entry) => (
            <Card key={entry.id} style={{ gap: 4 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Txt variant="heading" style={{ fontSize: 14, flex: 1 }}>
                  {humanize(entry.action.toLowerCase())}
                </Txt>
                <Txt variant="caption">{formatDate(entry.created_at)}</Txt>
              </Row>
              <Txt variant="muted">{entry.details}</Txt>
              <Txt variant="caption">
                {entry.user_name ? `${entry.user_name} (${entry.user_role})` : 'System / anonymous'}
                {entry.ip ? ` · ${entry.ip}` : ''}
              </Txt>
            </Card>
          ))}
          {query.hasNextPage ? <Button title="Load more" variant="secondary" loading={query.isFetchingNextPage} onPress={() => query.fetchNextPage()} /> : null}
        </View>
      )}
    </Screen>
  );
}
