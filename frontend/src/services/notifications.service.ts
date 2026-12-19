import {
  notificationItemSchema,
  notificationListSchema,
  readAllNotificationsSchema,
  unreadCountSchema,
} from '@/schemas/phase3.schema';
import type {
  ListNotificationsQuery,
  NotificationItem,
  NotificationList,
  ReadAllNotificationsResult,
  UnreadNotificationCount,
} from '@/types/notification.type';
import { apiClient } from './api-client';
import { ensureCsrfToken } from './csrf.service';
import { parseApiEnvelope } from './envelope';

export async function listNotifications(
  query: ListNotificationsQuery,
  signal?: AbortSignal,
): Promise<NotificationList> {
  const params: Record<string, string | number> = {
    page: query.page,
    pageSize: query.pageSize,
    unreadOnly: String(query.unreadOnly),
  };
  if (query.type !== 'all') params.type = query.type;
  const response = await apiClient.get('/notifications', { params, signal });
  return parseApiEnvelope(response.data, notificationListSchema);
}

export async function getUnreadNotificationCount(
  signal?: AbortSignal,
): Promise<UnreadNotificationCount> {
  const response = await apiClient.get('/notifications/unread-count', { signal });
  return parseApiEnvelope(response.data, unreadCountSchema);
}

export async function markAllNotificationsRead(): Promise<ReadAllNotificationsResult> {
  await ensureCsrfToken();
  const response = await apiClient.patch('/notifications/read-all', {});
  return parseApiEnvelope(response.data, readAllNotificationsSchema);
}

export async function markNotificationRead(id: string): Promise<NotificationItem> {
  await ensureCsrfToken();
  const response = await apiClient.patch(`/notifications/${encodeURIComponent(id)}/read`, {});
  return parseApiEnvelope(response.data, notificationItemSchema);
}

export async function deleteNotification(id: string): Promise<void> {
  await ensureCsrfToken();
  await apiClient.delete(`/notifications/${encodeURIComponent(id)}`);
}
