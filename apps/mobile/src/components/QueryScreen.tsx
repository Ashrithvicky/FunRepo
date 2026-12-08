import React from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { EmptyState, ErrorState, Screen, SkeletonList } from './ui';
import { errorMessage } from '../hooks/useAction';

type IconName = React.ComponentProps<typeof EmptyState>['icon'];

/** Standard page body for a query: skeleton -> error with retry -> empty state -> content. */
export function QueryScreen<T>({
  query,
  isEmpty,
  empty,
  header,
  children,
}: {
  query: UseQueryResult<T>;
  isEmpty?: (data: T) => boolean;
  empty?: { icon?: IconName; title: string; message?: string };
  header?: React.ReactNode;
  children: (data: T) => React.ReactNode;
}) {
  const refreshing = query.isRefetching && !query.isPending;
  const refresh = () => {
    query.refetch();
  };

  let body: React.ReactNode;
  if (query.isPending) body = <SkeletonList />;
  else if (query.data === undefined) body = <ErrorState message={errorMessage(query.error)} onRetry={refresh} />;
  else if (isEmpty?.(query.data) && empty) body = <EmptyState {...empty} />;
  else body = children(query.data);

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      {header}
      {body}
    </Screen>
  );
}
