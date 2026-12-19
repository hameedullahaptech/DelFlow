'use client';

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  deleteNotification,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/services/notifications.service';
import type { ListNotificationsQuery } from '@/types/notification.type';
import { dashboardQueryKeys, notificationsQueryKeys } from './query-keys';

export async function refreshNotificationViews(client: QueryClient): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: notificationsQueryKeys.all }),
    client.invalidateQueries({ queryKey: dashboardQueryKeys.all }),
  ]);
}

export function useNotifications(
  query: ListNotificationsQuery,
  options: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: notificationsQueryKeys.list(query),
    queryFn: ({ signal }) => listNotifications(query, signal),
    enabled: options.enabled ?? true,
    placeholderData: (previous) => previous,
  });
}

export function useUnreadNotificationCount() {
  return useQuery({
    queryKey: notificationsQueryKeys.unreadCount,
    queryFn: ({ signal }) => getUnreadNotificationCount(signal),
  });
}

export function useMarkNotificationRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onSuccess: () => refreshNotificationViews(client),
  });
}

export function useMarkAllNotificationsRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => refreshNotificationViews(client),
  });
}

export function useDeleteNotification() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteNotification(id),
    onSuccess: () => refreshNotificationViews(client),
  });
}
