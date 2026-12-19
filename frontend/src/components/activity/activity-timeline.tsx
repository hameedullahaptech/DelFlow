'use client';

import { Activity, Clock3 } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorAlert } from '@/components/ui/error-alert';
import { Skeleton } from '@/components/ui/skeleton';
import { absoluteTime, label, relativeTime } from '@/lib/format';
import type { ActivityItem } from '@/types/activity.type';

interface ActivityTimelineProps {
  items: ActivityItem[];
  isPending?: boolean;
  isError?: boolean;
  message?: string;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
}

export function ActivityTimeline({
  items,
  isPending = false,
  isError = false,
  message,
  onRetry,
  emptyTitle = 'No activity yet',
  emptyDescription = 'Actions on this item will appear here.',
}: ActivityTimelineProps) {
  if (isPending) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading activity">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorAlert
        message={message ?? 'Unable to load activity.'}
        onRetry={onRetry}
        retryLabel="Retry activity"
      />
    );
  }

  if (items.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <ol className="relative space-y-5 border-l border-border pl-6" aria-label="Activity timeline">
      {items.map((item) => {
        const timestamp = absoluteTime(item.createdAt);
        return (
          <li key={item.id} className="relative" aria-label="Activity entry">
            <span
              className="absolute -left-[31px] top-1 flex h-4 w-4 items-center justify-center rounded-full border bg-background text-primary"
              aria-hidden="true"
            >
              <Activity className="h-2.5 w-2.5" />
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{item.action}</span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                {label(item.entityType)}
              </span>
            </div>
            <p className="mt-1 break-words text-sm text-muted-foreground">{item.description}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Activity className="h-3 w-3" aria-hidden="true" />
                {item.actor ? item.actor.name : 'System'}
              </span>
              <time dateTime={item.createdAt} title={timestamp}>
                <Clock3 className="mr-1 inline h-3 w-3" aria-hidden="true" />
                {relativeTime(item.createdAt)} · {timestamp}
              </time>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
