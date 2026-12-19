import { apiClient } from '@/services/api-client';
import { ensureCsrfToken } from '@/services/csrf.service';
import { listProjectActivity, listTaskActivity } from '@/services/activity.service';
import { getDashboardSummary } from '@/services/dashboard.service';
import {
  deleteNotification,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/services/notifications.service';
import { notificationItemSchema, notificationListSchema } from '@/schemas/phase3.schema';

jest.mock('@/services/api-client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() },
}));

jest.mock('@/services/csrf.service', () => ({
  ensureCsrfToken: jest.fn().mockResolvedValue(undefined),
  readCsrfCookie: jest.fn().mockReturnValue('csrf-token'),
}));

const client = apiClient as jest.Mocked<typeof apiClient>;
const ID = '4bc92b78-d39c-48a9-858f-d89aae422722';

function notification() {
  return {
    id: ID,
    userId: ID,
    type: 'task_assigned',
    payload: {
      title: 'You were assigned',
      message: 'A new task is waiting for you',
      actionUrl: `/projects/${ID}/tasks/${ID}`,
      taskId: ID,
    },
    isRead: false,
    createdAt: '2026-11-28T00:00:00.000Z',
  };
}

function envelope(data: unknown) {
  return { statusCode: 200, data, requestId: 'request-1', timestamp: '2026-11-28T00:00:00.000Z' };
}

function activityItem() {
  return {
    id: ID,
    action: 'task.created',
    description: 'Created task Review API',
    entityType: 'task',
    entityId: ID,
    actor: { id: ID, name: 'Admin User' },
    createdAt: '2026-11-28T00:00:00.000Z',
  };
}

function summary() {
  return {
    stats: {
      totalProjects: 2,
      openTasks: 3,
      completedThisWeek: 1,
      overdueTasks: 0,
      unreadNotifications: 4,
    },
    charts: {
      statusDistribution: [{ label: 'todo', value: 3 }],
      completionTrend: [{ date: '2026-11-28', completed: 1, created: 3 }],
    },
    recentProjects: [
      {
        id: ID,
        name: 'Apollo',
        status: 'active',
        updatedAt: '2026-11-28T00:00:00.000Z',
        viewerRole: 'owner',
      },
    ],
    recentTasks: [
      {
        id: ID,
        title: 'Review API',
        status: 'todo',
        priority: 'high',
        projectId: ID,
        projectName: 'Apollo',
        dueDate: null,
        updatedAt: '2026-11-28T00:00:00.000Z',
      },
    ],
    recentActivity: [activityItem()],
    recentNotifications: [notification()],
  };
}

describe('Phase 3 frontend services and schemas', () => {
  it('forwards notification filters and parses the list envelope', async () => {
    client.get.mockResolvedValueOnce({
      data: envelope({ items: [notification()], meta: { total: 1, page: 2, pageSize: 10 } }),
    });

    const result = await listNotifications({
      page: 2,
      pageSize: 10,
      type: 'task_assigned',
      unreadOnly: true,
    });

    expect(result.items).toHaveLength(1);
    expect(client.get).toHaveBeenCalledWith('/notifications', {
      params: { page: 2, pageSize: 10, unreadOnly: 'true', type: 'task_assigned' },
      signal: undefined,
    });
  });

  it('omits the type filter for all notifications', async () => {
    client.get.mockResolvedValueOnce({
      data: envelope({ items: [], meta: { total: 0, page: 1, pageSize: 20 } }),
    });
    await listNotifications({ page: 1, pageSize: 20, type: 'all', unreadOnly: false });
    expect(client.get).toHaveBeenCalledWith('/notifications', {
      params: { page: 1, pageSize: 20, unreadOnly: 'false' },
      signal: undefined,
    });
  });

  it('reads the unread count and sends CSRF-protected notification mutations', async () => {
    client.get.mockResolvedValueOnce({ data: envelope({ count: 4 }) });
    client.patch.mockResolvedValueOnce({ data: envelope({ updated: 4 }) });
    client.patch.mockResolvedValueOnce({ data: envelope(notification()) });
    client.delete.mockResolvedValueOnce({ status: 204 });

    await expect(getUnreadNotificationCount()).resolves.toEqual({ count: 4 });
    await expect(markAllNotificationsRead()).resolves.toEqual({ updated: 4 });
    await expect(markNotificationRead(ID)).resolves.toMatchObject({ id: ID });
    await expect(deleteNotification(ID)).resolves.toBeUndefined();

    expect(client.get).toHaveBeenCalledWith('/notifications/unread-count', { signal: undefined });
    expect(client.patch).toHaveBeenNthCalledWith(1, '/notifications/read-all', {});
    expect(client.patch).toHaveBeenNthCalledWith(2, `/notifications/${ID}/read`, {});
    expect(client.delete).toHaveBeenCalledWith(`/notifications/${ID}`);
    expect(ensureCsrfToken).toHaveBeenCalledTimes(3);
  });

  it('reads membership-scoped project and task activity', async () => {
    const data = { items: [activityItem()], meta: { total: 1, page: 1, pageSize: 10 } };
    client.get.mockResolvedValue({ data: envelope(data) });

    await expect(listProjectActivity(ID, 1, 10)).resolves.toMatchObject({ items: [{ id: ID }] });
    await expect(listTaskActivity(ID, 2, 10)).resolves.toMatchObject({ items: [{ id: ID }] });

    expect(client.get).toHaveBeenNthCalledWith(1, `/projects/${ID}/activity`, {
      params: { page: 1, pageSize: 10 },
      signal: undefined,
    });
    expect(client.get).toHaveBeenNthCalledWith(2, `/tasks/${ID}/activity`, {
      params: { page: 2, pageSize: 10 },
      signal: undefined,
    });
  });

  it('parses the full dashboard summary envelope', async () => {
    client.get.mockResolvedValueOnce({ data: envelope(summary()) });
    const result = await getDashboardSummary();
    expect(result.stats.unreadNotifications).toBe(4);
    expect(result.charts.completionTrend).toHaveLength(1);
    expect(result.recentNotifications[0]?.type).toBe('task_assigned');
    expect(client.get).toHaveBeenCalledWith('/dashboard/summary', { signal: undefined });
  });

  it('rejects malformed notification and dashboard data', () => {
    expect(notificationListSchema.safeParse({ items: [{ id: 'x' }] }).success).toBe(false);
    expect(notificationItemSchema.safeParse({ ...notification(), type: 'unknown' }).success).toBe(
      false,
    );
  });
});
