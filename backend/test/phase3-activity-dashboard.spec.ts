import { NotFoundException } from '@nestjs/common';
import { ProjectRole, TaskStatus } from '@prisma/client';
import type { JsonLoggerService } from '../src/common/utils/json-logger.service';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import { createDomainEvent, DOMAIN_EVENTS } from '../src/events/domain-events';
import { EventBusService } from '../src/events/event-bus.service';
import { ActivityService } from '../src/modules/activity/activity.service';
import type { ProjectAccessService } from '../src/modules/projects/project-access.service';
import { CacheService } from '../src/modules/cache/cache.service';
import { DashboardCacheListener } from '../src/modules/dashboard/dashboard-cache.listener';
import { DashboardService } from '../src/modules/dashboard/dashboard.service';
import {
  isValidTimezone,
  localDateKey,
  startOfLocalDay,
  startOfLocalWeek,
  startOfTrend,
  trendDateKeys,
} from '../src/modules/dashboard/timezone.util';
import type { ActivityService as ActivityServiceContract } from '../src/modules/activity/activity.service';
import type { NotificationService } from '../src/modules/notification/notification.service';

const USER_ID = '22222222-2222-4222-8222-222222222222';
const ACTOR_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const PROJECT_ID = '55555555-5555-4555-8555-555555555555';
const TASK_ID = '66666666-6666-4666-8666-666666666666';
const AUDIT_ID = '77777777-7777-4777-8777-777777777777';

function transaction(prisma: Record<string, unknown>) {
  return jest.fn(async (input: unknown) => {
    if (Array.isArray(input)) return Promise.all(input);
    return (input as (tx: Record<string, unknown>) => Promise<unknown>)(prisma);
  });
}

function loggerMock(): JsonLoggerService {
  return {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  } as unknown as JsonLoggerService;
}

function auditRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: AUDIT_ID,
    userId: ACTOR_ID,
    projectId: PROJECT_ID,
    taskId: TASK_ID,
    module: 'task',
    action: 'task.updated',
    entityId: TASK_ID,
    createdAt: new Date('2026-01-05T10:00:00.000Z'),
    ...overrides,
  };
}

describe('ActivityService', () => {
  function harness() {
    const prisma = {
      auditLog: {
        findMany: jest.fn(async (): Promise<unknown[]> => [auditRecord()]),
        count: jest.fn(async () => 1),
      },
      user: {
        findMany: jest.fn(
          async (): Promise<unknown[]> => [
            { id: ACTOR_ID, firstName: 'Project', lastName: 'Owner' },
          ],
        ),
      },
      projectMember: {
        findMany: jest.fn(
          async (): Promise<unknown[]> => [{ projectId: PROJECT_ID, userId: USER_ID }],
        ),
      },
      task: {
        findFirst: jest.fn(async (): Promise<unknown> => ({ id: TASK_ID, projectId: PROJECT_ID })),
      },
      $transaction: jest.fn(),
    };
    (prisma as { $transaction: unknown }).$transaction = transaction(prisma);
    const access = { context: jest.fn(async () => ({ role: ProjectRole.viewer })) };
    const service = new ActivityService(
      prisma as unknown as PrismaService,
      access as unknown as ProjectAccessService,
    );
    return { service, prisma, access };
  }

  it('lists project activity only after verifying membership', async () => {
    const h = harness();
    const result = await h.service.listProject(PROJECT_ID, USER_ID, { page: 1, pageSize: 10 });
    expect(h.access.context).toHaveBeenCalledWith(PROJECT_ID, USER_ID);
    expect(h.prisma.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { projectId: PROJECT_ID }, take: 10 }),
    );
    expect(result.items[0]).toMatchObject({
      action: 'task.updated',
      description: 'updated the task',
      entityType: 'task',
      actor: { id: ACTOR_ID, name: 'Project Owner' },
    });
  });

  it('lists task activity only for existing tasks visible to the user', async () => {
    const h = harness();
    await expect(
      h.service.listTask(TASK_ID, USER_ID, { page: 2, pageSize: 5 }),
    ).resolves.toMatchObject({ meta: { total: 1, page: 2, pageSize: 5 } });
    expect(h.prisma.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { taskId: TASK_ID }, skip: 5, take: 5 }),
    );

    h.prisma.task.findFirst.mockResolvedValueOnce(null);
    await expect(h.service.listTask(TASK_ID, USER_ID, { page: 1, pageSize: 5 })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('returns recent activity only from projects the user belongs to', async () => {
    const h = harness();
    await expect(h.service.recent(USER_ID, 10)).resolves.toHaveLength(1);
    expect(h.prisma.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { projectId: { in: [PROJECT_ID] } }, take: 10 }),
    );
    h.prisma.projectMember.findMany.mockResolvedValueOnce([]);
    await expect(h.service.recent(USER_ID)).resolves.toEqual([]);
  });

  it('uses sanitized fallback descriptions for unknown actions and missing actors', async () => {
    const h = harness();
    h.prisma.auditLog.findMany.mockResolvedValueOnce([
      auditRecord({ action: 'custom.action', module: 'other', userId: OTHER_ID }),
    ]);
    h.prisma.user.findMany.mockResolvedValueOnce([]);
    const result = await h.service.listProject(PROJECT_ID, USER_ID, {});
    expect(result.items[0]).toMatchObject({
      description: 'made an update',
      entityType: 'record',
      actor: null,
    });
  });
});

describe('dashboard timezone utilities', () => {
  it('validates timezones and computes local day/week boundaries', () => {
    expect(isValidTimezone('Asia/Karachi')).toBe(true);
    expect(isValidTimezone('Not/AZone')).toBe(false);

    const now = new Date('2026-11-28T18:30:00.000Z');
    expect(localDateKey(now, 'Asia/Karachi')).toBe('2026-11-28');
    expect(startOfLocalDay(now, 'UTC').toISOString()).toBe('2026-11-28T00:00:00.000Z');
    expect(startOfLocalWeek(now, 'UTC').toISOString()).toBe('2026-11-23T00:00:00.000Z');
    expect(startOfTrend(now, 'UTC', 14).toISOString()).toBe('2026-11-15T00:00:00.000Z');
    expect(trendDateKeys(now, 'UTC', 3)).toEqual(['2026-11-26', '2026-11-27', '2026-11-28']);
  });
});

describe('DashboardService', () => {
  function harness() {
    const cachedSummary = { stats: { totalProjects: 99 } };
    const cache = {
      get: jest.fn(async (): Promise<unknown> => null),
      set: jest.fn(async () => undefined),
      delete: jest.fn(async () => undefined),
    };
    const prisma = {
      user: {
        findUnique: jest.fn(async (): Promise<unknown> => ({ timezone: 'Asia/Karachi' })),
      },
      projectMember: {
        findMany: jest.fn(
          async (): Promise<unknown[]> => [
            { projectId: PROJECT_ID, userId: USER_ID, role: 'owner' },
          ],
        ),
      },
      task: {
        count: jest
          .fn(async () => 3)
          .mockResolvedValueOnce(4)
          .mockResolvedValueOnce(2)
          .mockResolvedValueOnce(3),
        groupBy: jest.fn(
          async (): Promise<unknown[]> => [
            { status: TaskStatus.todo, _count: { _all: 3 } },
            { status: TaskStatus.done, _count: { _all: 1 } },
          ],
        ),
        findMany: jest.fn(
          async (args?: { select?: { project?: unknown } }): Promise<unknown[]> =>
            args?.select?.project
              ? [
                  {
                    id: TASK_ID,
                    title: 'Task',
                    status: TaskStatus.todo,
                    priority: 'medium',
                    dueDate: null,
                    updatedAt: new Date('2026-11-27T10:00:00.000Z'),
                    projectId: PROJECT_ID,
                    project: { name: 'Project' },
                  },
                ]
              : [
                  {
                    createdAt: new Date('2026-11-20T10:00:00.000Z'),
                    completedAt: new Date('2026-11-21T10:00:00.000Z'),
                  },
                ],
        ),
      },
      notification: { count: jest.fn(async () => 2) },
      project: {
        findMany: jest.fn(
          async (): Promise<unknown[]> => [
            {
              id: PROJECT_ID,
              name: 'Project',
              status: 'active',
              updatedAt: new Date('2026-11-27T10:00:00.000Z'),
            },
          ],
        ),
      },
      $transaction: jest.fn(),
    };
    (prisma as { $transaction: unknown }).$transaction = transaction(prisma);
    const activity = {
      recent: jest.fn(async (): Promise<unknown[]> => [auditRecord()]),
    };
    const notifications = {
      list: jest.fn(async () => ({
        items: [
          {
            id: '88888888-8888-4888-8888-888888888888',
            userId: USER_ID,
            type: 'task_assigned',
            payload: { title: 'T', message: 'M', actionUrl: '/tasks' },
            isRead: false,
            createdAt: new Date('2026-11-28T08:00:00.000Z'),
          },
        ],
        meta: { total: 1, page: 1, pageSize: 5 },
      })),
    };
    const logger = loggerMock();
    const service = new DashboardService(
      prisma as unknown as PrismaService,
      cache as unknown as CacheService,
      activity as unknown as ActivityServiceContract,
      notifications as unknown as NotificationService,
      logger,
    );
    return { service, prisma, cache, activity, notifications, logger, cachedSummary };
  }

  it('returns a cached summary without re-aggregating', async () => {
    const h = harness();
    h.cache.get.mockResolvedValueOnce(h.cachedSummary);
    await expect(h.service.summary(USER_ID)).resolves.toBe(h.cachedSummary);
    expect(h.prisma.task.count).not.toHaveBeenCalled();
  });

  it('aggregates membership-scoped stats, charts and widgets on cache miss', async () => {
    const h = harness();
    const summary = await h.service.summary(USER_ID);
    expect(summary.stats).toMatchObject({
      totalProjects: 1,
      openTasks: 4,
      completedThisWeek: 3,
      overdueTasks: 2,
      unreadNotifications: 2,
    });
    expect(summary.charts.statusDistribution).toEqual([
      { label: 'To do', value: 3 },
      { label: 'In progress', value: 0 },
      { label: 'In review', value: 0 },
      { label: 'Done', value: 1 },
    ]);
    expect(summary.charts.completionTrend).toHaveLength(14);
    expect(summary.recentProjects[0]).toMatchObject({ id: PROJECT_ID, viewerRole: 'owner' });
    expect(summary.recentTasks).toEqual([
      expect.objectContaining({ id: TASK_ID, projectName: 'Project' }),
    ]);
    expect(summary.recentActivity[0].createdAt).toEqual('2026-01-05T10:00:00.000Z');
    expect(summary.recentNotifications[0].createdAt).toEqual('2026-11-28T08:00:00.000Z');
    expect(h.cache.set).toHaveBeenCalledWith(`dashboard:summary:${USER_ID}`, summary, 60);
  });

  it('continues when cache reads and writes fail', async () => {
    const h = harness();
    h.cache.get.mockRejectedValueOnce(new Error('redis down'));
    h.cache.set.mockRejectedValueOnce(new Error('redis down'));
    await expect(h.service.summary(USER_ID)).resolves.toMatchObject({
      stats: expect.any(Object),
    });
    expect(h.logger.warn).toHaveBeenCalledTimes(2);
  });

  it('invalidates one user and all project members', async () => {
    const h = harness();
    await h.service.invalidate(USER_ID);
    expect(h.cache.delete).toHaveBeenCalledWith(`dashboard:summary:${USER_ID}`);

    h.cache.delete.mockClear();
    await h.service.invalidateProject(PROJECT_ID, [ACTOR_ID]);
    expect(h.cache.delete).toHaveBeenCalledWith(`dashboard:summary:${USER_ID}`);
    expect(h.cache.delete).toHaveBeenCalledWith(`dashboard:summary:${ACTOR_ID}`);

    h.cache.delete.mockRejectedValueOnce(new Error('redis down'));
    await expect(h.service.invalidate(OTHER_ID)).resolves.toBeUndefined();
    expect(h.logger.warn).toHaveBeenCalled();
  });

  it('handles missing users, invalid timezones, sparse groups and payload fallbacks', async () => {
    const h = harness();
    h.prisma.user.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ timezone: 'Not/AZone' });
    h.prisma.task.groupBy.mockResolvedValueOnce([{ status: TaskStatus.todo }]);
    h.prisma.task.findMany.mockImplementation(
      async (args?: { select?: { project?: unknown } }): Promise<unknown[]> =>
        args?.select?.project
          ? [
              {
                id: TASK_ID,
                title: 'Task',
                status: TaskStatus.todo,
                priority: 'medium',
                dueDate: new Date('2026-11-29T10:00:00.000Z'),
                updatedAt: new Date('2026-11-27T10:00:00.000Z'),
                projectId: PROJECT_ID,
                project: { name: 'Project' },
              },
            ]
          : [
              { createdAt: new Date('2020-01-01T10:00:00.000Z'), completedAt: null },
              {
                createdAt: new Date('2026-11-20T10:00:00.000Z'),
                completedAt: new Date('2020-01-01T10:00:00.000Z'),
              },
              {
                createdAt: new Date('2026-11-20T10:00:00.000Z'),
                completedAt: new Date('2026-11-21T10:00:00.000Z'),
              },
            ],
    );
    h.prisma.project.findMany.mockResolvedValueOnce([
      {
        id: PROJECT_ID,
        name: 'Project',
        status: 'active',
        updatedAt: new Date('2026-11-27T10:00:00.000Z'),
      },
      {
        id: OTHER_ID,
        name: 'Other',
        status: 'active',
        updatedAt: new Date('2026-11-26T10:00:00.000Z'),
      },
    ]);

    const first = await h.service.summary(USER_ID);
    await expect(h.service.summary(USER_ID)).resolves.toHaveProperty('stats');
    expect(first.charts.statusDistribution[0]).toEqual({ label: 'To do', value: 0 });
    expect(first.charts.completionTrend.filter((point) => point.completed > 0)).toHaveLength(1);
    expect(first.recentProjects[1]).toMatchObject({ id: OTHER_ID, viewerRole: 'viewer' });
    expect(first.recentTasks[0].dueDate).toBe('2026-11-29');
  });

  it('logs non-Error cache failures without failing dashboard reads', async () => {
    const h = harness();
    h.cache.get.mockRejectedValueOnce('redis down');
    h.cache.set.mockRejectedValueOnce('redis down');
    h.cache.delete.mockRejectedValueOnce('redis down');
    await expect(h.service.summary(USER_ID)).resolves.toHaveProperty('stats');
    await expect(h.service.invalidate(USER_ID)).resolves.toBeUndefined();
    expect(h.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('unknown error'),
      DashboardService.name,
    );
  });
});

describe('DashboardCacheListener', () => {
  it('invalidates affected users for task, notification and audit events', async () => {
    const events = new EventBusService();
    const dashboard = {
      invalidate: jest.fn(async () => undefined),
      invalidateProject: jest.fn(async () => undefined),
    };
    const listener = new DashboardCacheListener(events, dashboard as unknown as DashboardService);
    listener.onApplicationBootstrap();

    await events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.TASK_UPDATED, {
        taskId: TASK_ID,
        projectId: PROJECT_ID,
        actorId: ACTOR_ID,
        taskTitle: 'Task',
        projectName: 'Project',
      }),
    );
    await events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.NOTIFICATION_READ, { userId: USER_ID }),
    );
    await events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.AUDIT_RECORDED, {
        projectId: PROJECT_ID,
        actorId: ACTOR_ID,
        module: 'task_comment',
        action: 'comment.created',
        entityId: TASK_ID,
      }),
    );
    await events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.AUDIT_RECORDED, {
        actorId: ACTOR_ID,
        module: 'jobs',
        action: 'job.retried',
        entityId: TASK_ID,
      }),
    );

    expect(dashboard.invalidateProject).toHaveBeenCalledWith(PROJECT_ID, [ACTOR_ID]);
    expect(dashboard.invalidate).toHaveBeenCalledWith(USER_ID);
    expect(dashboard.invalidate).toHaveBeenCalledWith(ACTOR_ID);
    listener.onModuleDestroy();
    expect(events.listenerCount(DOMAIN_EVENTS.TASK_UPDATED)).toBe(0);
  });
});
