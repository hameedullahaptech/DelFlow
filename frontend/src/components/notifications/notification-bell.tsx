'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  CalendarClock,
  Check,
  CircleCheck,
  Clock3,
  FolderPlus,
  Inbox,
  MessageSquare,
  UserPlus,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorAlert } from '@/components/ui/error-alert';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useMarkNotificationRead,
  useNotifications,
  useUnreadNotificationCount,
} from '@/hooks/use-notifications';
import { useNotificationPolling } from '@/hooks/use-notification-polling';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/errors';
import { absoluteTime, label, notificationActionHref, relativeTime } from '@/lib/format';
import type { ListNotificationsQuery, NotificationType } from '@/types/notification.type';

const PREVIEW_QUERY: ListNotificationsQuery = {
  page: 1,
  pageSize: 5,
  type: 'all',
  unreadOnly: false,
};

const typeIcons: Record<NotificationType, typeof Bell> = {
  task_assigned: UserPlus,
  task_status_changed: CircleCheck,
  comment_mention: MessageSquare,
  due_soon: CalendarClock,
  project_invite: FolderPlus,
};

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { notify } = useToast();
  const count = useUnreadNotificationCount();
  const preview = useNotifications(PREVIEW_QUERY, { enabled: open });
  const markRead = useMarkNotificationRead();
  const unread = count.data?.count ?? 0;

  const poll = useCallback(async () => {
    const countResult = await count.refetch();
    if (countResult.isError) return false;
    if (!open) return true;
    const listResult = await preview.refetch();
    return !listResult.isError;
  }, [count, open, preview]);

  // Plain polling with exponential backoff and cleanup on unmount.
  useNotificationPolling({ poll });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  async function markOne(id: string) {
    try {
      await markRead.mutateAsync(id);
      notify({ title: 'Notification marked as read', variant: 'success' });
    } catch (error) {
      notify({
        title: 'Could not mark as read',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function openNotification(id: string, actionUrl: string) {
    setOpen(false);
    try {
      await markRead.mutateAsync(id);
    } catch (error) {
      notify({
        title: 'Could not mark as read',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
    router.push(notificationActionHref(actionUrl));
  }

  return (
    <div ref={containerRef} className="relative shrink-0">
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Notifications${unread > 0 ? `, ${unread} unread` : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((current) => !current)}
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unread > 0 ? (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </Button>
      <span className="sr-only" aria-live="polite">
        {count.isPending ? 'Loading unread notifications' : `${unread} unread notifications`}
      </span>

      {open ? (
        <div
          role="dialog"
          aria-label="Notification preview"
          className="absolute right-0 top-12 z-30 w-[min(22rem,calc(100vw-2rem))] rounded-xl border bg-card p-4 text-card-foreground shadow-xl"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">Notifications</p>
            <Badge variant={unread > 0 ? 'destructive' : 'secondary'}>{unread} unread</Badge>
          </div>

          {count.isError ? (
            <ErrorAlert
              message={errorMessage(count.error, 'Unable to load the unread count.')}
              onRetry={() => void count.refetch()}
            />
          ) : null}
          {preview.isPending ? (
            <div className="space-y-3" aria-busy="true" aria-label="Loading notifications">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : null}
          {preview.isError ? (
            <ErrorAlert
              message={errorMessage(preview.error, 'Unable to load notifications.')}
              onRetry={() => void preview.refetch()}
            />
          ) : null}
          {preview.data && preview.data.items.length === 0 ? (
            <EmptyState
              title="You're all caught up"
              description="New notifications will appear here."
            />
          ) : null}

          {preview.data && preview.data.items.length > 0 ? (
            <ul className="max-h-80 space-y-2 overflow-y-auto" aria-label="Recent notifications">
              {preview.data.items.map((item) => {
                const Icon = typeIcons[item.type];
                const timestamp = absoluteTime(item.createdAt);
                return (
                  <li
                    key={item.id}
                    className={`rounded-lg border p-3 ${item.isRead ? 'bg-card' : 'bg-primary/5'}`}
                  >
                    <div className="flex gap-3">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          className="text-left text-sm font-medium hover:underline"
                          onClick={() => void openNotification(item.id, item.payload.actionUrl)}
                        >
                          {item.payload.title}
                        </button>
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                          {item.payload.message}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <Badge variant="outline">{label(item.type)}</Badge>
                          <time dateTime={item.createdAt} title={timestamp}>
                            <Clock3 className="mr-1 inline h-3 w-3" aria-hidden="true" />
                            {relativeTime(item.createdAt)}
                          </time>
                        </div>
                      </div>
                      {!item.isRead ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 shrink-0"
                          aria-label={`Mark ${item.payload.title} as read`}
                          disabled={markRead.isPending}
                          onClick={() => void markOne(item.id)}
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}

          <div className="mt-3 flex items-center justify-between border-t pt-3">
            <Button variant="ghost" size="sm" onClick={() => void count.refetch()}>
              Refresh
            </Button>
            <Button asChild variant="outline" size="sm" onClick={() => setOpen(false)}>
              <Link href="/notifications">
                <Inbox className="h-4 w-4" aria-hidden="true" />
                View all
              </Link>
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
