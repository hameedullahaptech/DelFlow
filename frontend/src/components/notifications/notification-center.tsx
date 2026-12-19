'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CalendarClock,
  Check,
  CircleCheck,
  Clock3,
  FolderPlus,
  Inbox,
  MessageSquare,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorAlert } from '@/components/ui/error-alert';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useDeleteNotification,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadNotificationCount,
} from '@/hooks/use-notifications';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/errors';
import { absoluteTime, label, notificationActionHref, relativeTime } from '@/lib/format';
import type {
  ListNotificationsQuery,
  NotificationItem,
  NotificationType,
} from '@/types/notification.type';

const PAGE_SIZE = 20;
const typeIcons: Record<NotificationType, typeof Inbox> = {
  task_assigned: UserPlus,
  task_status_changed: CircleCheck,
  comment_mention: MessageSquare,
  due_soon: CalendarClock,
  project_invite: FolderPlus,
};

export function NotificationCenter() {
  const router = useRouter();
  const { notify } = useToast();
  const [query, setQuery] = useState<ListNotificationsQuery>({
    page: 1,
    pageSize: PAGE_SIZE,
    type: 'all',
    unreadOnly: false,
  });
  const [deleteTarget, setDeleteTarget] = useState<NotificationItem | null>(null);
  const notifications = useNotifications(query);
  const count = useUnreadNotificationCount();
  const markOne = useMarkNotificationRead();
  const markAll = useMarkAllNotificationsRead();
  const remove = useDeleteNotification();

  const items = notifications.data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((notifications.data?.meta.total ?? 0) / PAGE_SIZE));

  async function handleMarkOne(item: NotificationItem) {
    try {
      await markOne.mutateAsync(item.id);
      notify({ title: 'Notification marked as read', variant: 'success' });
    } catch (error) {
      notify({
        title: 'Mark as read failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function handleMarkAll() {
    try {
      const result = await markAll.mutateAsync();
      notify({
        title: 'All notifications marked as read',
        description: `${result.updated} updated.`,
        variant: 'success',
      });
    } catch (error) {
      notify({
        title: 'Mark all failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await remove.mutateAsync(deleteTarget.id);
      notify({ title: 'Notification deleted', variant: 'success' });
      setDeleteTarget(null);
    } catch (error) {
      notify({
        title: 'Delete failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function handleOpen(item: NotificationItem) {
    try {
      if (!item.isRead) await markOne.mutateAsync(item.id);
    } catch (error) {
      notify({
        title: 'Could not mark as read',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
    router.push(notificationActionHref(item.payload.actionUrl));
  }

  return (
    <div id="main-content" className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Phase 3</p>
          <h1 className="text-3xl font-semibold tracking-tight">Notifications</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Review activity across your projects and tasks. Unread items are highlighted until you
            mark them as read.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => void handleMarkAll()}
          disabled={markAll.isPending || (count.data?.count ?? 0) === 0}
        >
          <Check className="h-4 w-4" aria-hidden="true" />
          {markAll.isPending ? 'Marking…' : 'Read all'}
        </Button>
      </header>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
          <div>
            <CardTitle>Your notifications</CardTitle>
            <CardDescription>
              {count.isPending
                ? 'Loading unread count…'
                : `${count.data?.count ?? 0} unread · ${notifications.data?.meta.total ?? 0} total`}
            </CardDescription>
          </div>
          {count.isError ? (
            <Button variant="ghost" size="sm" onClick={() => void count.refetch()}>
              Retry count
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor="notification-type" className="text-sm font-medium">
                Notification type
              </label>
              <Select
                id="notification-type"
                value={query.type}
                onChange={(event) =>
                  setQuery((current) => ({
                    ...current,
                    type: event.target.value as ListNotificationsQuery['type'],
                    page: 1,
                  }))
                }
              >
                <option value="all">All types</option>
                <option value="task_assigned">Task assigned</option>
                <option value="task_status_changed">Task status changed</option>
                <option value="comment_mention">Comment mention</option>
                <option value="due_soon">Due soon</option>
                <option value="project_invite">Project invite</option>
              </Select>
            </div>
            <div className="space-y-2">
              <label htmlFor="notification-read-status" className="text-sm font-medium">
                Read status
              </label>
              <Select
                id="notification-read-status"
                value={query.unreadOnly ? 'unread' : 'all'}
                onChange={(event) =>
                  setQuery((current) => ({
                    ...current,
                    unreadOnly: event.target.value === 'unread',
                    page: 1,
                  }))
                }
              >
                <option value="all">All notifications</option>
                <option value="unread">Unread only</option>
              </Select>
            </div>
          </div>

          {notifications.isPending ? (
            <div className="space-y-3" aria-busy="true" aria-label="Loading notifications">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : null}
          {notifications.isError ? (
            <ErrorAlert
              message={errorMessage(notifications.error, 'Unable to load notifications.')}
              onRetry={() => void notifications.refetch()}
            />
          ) : null}
          {notifications.data && items.length === 0 ? (
            <EmptyState
              title="No notifications"
              description="Try another filter, or check back after your team takes action."
              action={
                <Button variant="outline" size="sm" onClick={() => void notifications.refetch()}>
                  Refresh
                </Button>
              }
            />
          ) : null}

          {items.length > 0 ? (
            <ul className="space-y-3" aria-label="Notifications">
              {items.map((item) => {
                const Icon = typeIcons[item.type];
                const timestamp = absoluteTime(item.createdAt);
                return (
                  <li
                    key={item.id}
                    aria-label="Notification"
                    data-testid="notification-item"
                    className={`rounded-lg border p-4 ${item.isRead ? 'bg-card' : 'border-primary/30 bg-primary/5'}`}
                  >
                    <div className="flex flex-wrap items-start gap-3">
                      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            className="text-left text-sm font-semibold hover:underline"
                            onClick={() => void handleOpen(item)}
                          >
                            {item.payload.title}
                          </button>
                          <Badge variant={item.isRead ? 'secondary' : 'default'}>
                            {item.isRead ? 'Read' : 'Unread'}
                          </Badge>
                          <Badge variant="outline">{label(item.type)}</Badge>
                        </div>
                        <p className="break-words text-sm text-muted-foreground">
                          {item.payload.message}
                        </p>
                        {item.payload.commentPreview ? (
                          <p className="border-l-2 pl-3 text-xs italic text-muted-foreground">
                            “{item.payload.commentPreview}”
                          </p>
                        ) : null}
                        <time
                          dateTime={item.createdAt}
                          title={timestamp}
                          className="block text-xs text-muted-foreground"
                        >
                          {relativeTime(item.createdAt)} · {timestamp}
                        </time>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {!item.isRead ? (
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Mark ${item.payload.title} as read`}
                            disabled={markOne.isPending}
                            onClick={() => void handleMarkOne(item)}
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                            Mark read
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete ${item.payload.title}`}
                          disabled={remove.isPending}
                          onClick={() => setDeleteTarget(item)}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          Delete
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              Page {query.page} of {totalPages}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={query.page <= 1 || notifications.isFetching}
                onClick={() => setQuery((current) => ({ ...current, page: current.page - 1 }))}
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                aria-label="Next notification page"
                disabled={query.page >= totalPages || notifications.isFetching}
                onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))}
              >
                Next
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard">
                <Clock3 className="h-4 w-4" aria-hidden="true" />
                Back to overview
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete this notification?"
        description={`${deleteTarget?.payload.title ?? 'This notification'} will be removed from your list.`}
        confirmLabel="Delete notification"
        pending={remove.isPending}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
