import { NotFoundException } from '@nestjs/common';
import { NotificationType, ProjectRole, TaskStatus } from '@prisma/client';
import type { AppConfigService } from '../src/config/app-config.service';
import type { CorrelationContextService } from '../src/common/services/correlation-context.service';
import type { JsonLoggerService } from '../src/common/utils/json-logger.service';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import { createDomainEvent, DOMAIN_EVENTS } from '../src/events/domain-events';
import { EventBusService } from '../src/events/event-bus.service';
import { EmailNotificationChannel } from '../src/modules/notification/channels/email-notification.channel';
import { InAppNotificationChannel } from '../src/modules/notification/channels/in-app-notification.channel';
import { NotificationEmailJob } from '../src/modules/notification/dto/notification-email.job';
import { NotificationEventListener } from '../src/modules/notification/notification-events.listener';
import {
  formatStatus,
  isNotificationType,
  parseNotificationPayload,
} from '../src/modules/notification/notification-payload';
import { NotificationService } from '../src/modules/notification/notification.service';
import { notificationTemplate } from '../src/modules/notification/templates/notification-email.template';
import { ReminderSchedulerService } from '../src/modules/notification/reminder-scheduler.service';
import type { EmailQueueService } from '../src/modules/email/email-queue.service';
import type { QueueRegistryService } from '../src/queues/queue-registry.service';

const USER_ID = '22222222-2222-4222-8222-222222222222';
const ACTOR_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_ID = '44444444-4444-4444-8444-444444444444';
const TASK_ID = '55555555-5555-4555-8555-555555555555';
const PROJECT_ID = '66666666-6666-4666-8666-666666666666';
const COMMENT_ID = '77777777-7777-4777-8777-777777777777';
const NOTIFICATION_ID = '88888888-8888-4888-8888-888888888888';
const FRONTEND_URL = 'http://localhost:3000';

function transaction(prisma: Record<string, unknown>) {
  return jest.fn(async (input: unknown) => {
    if (Array.isArray(input)) return Promise.all(input);
    return (input as (tx: Record<string, unknown>) => Promise<unknown>)(prisma);
  });
}

function correlationMock(): CorrelationContextService {
  return {
    createId: jest.fn(() => 'request-1'),
    getId: jest.fn(() => 'request-1'),
    runWithId: jest.fn(async (_id: string, callback: () => unknown) => callback()),
    toJobHeaders: jest.fn(() => ({ requestId: 'request-1' })),
  } as unknown as CorrelationContextService;
}

function loggerMock(): JsonLoggerService {
  return {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  } as unknown as JsonLoggerService;
}

function configMock(): AppConfigService {
  return { app: { frontendUrl: FRONTEND_URL } } as AppConfigService;
}

function notificationRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: NOTIFICATION_ID,
    userId: USER_ID,
    type: NotificationType.task_assigned,
    payload: {
      title: 'Assigned',
      message: 'You were assigned',
      actionUrl: `/projects/${PROJECT_ID}/tasks/${TASK_ID}`,
      taskId: TASK_ID,
      projectId: PROJECT_ID,
    },
    isRead: false,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

function notificationHarness() {
  const prisma = {
    notification: {
      findMany: jest.fn(async (): Promise<unknown[]> => [notificationRecord()]),
      count: jest.fn(async () => 1),
      findFirst: jest.fn(async (): Promise<unknown | null> => null),
      create: jest.fn(async () => ({ id: NOTIFICATION_ID })),
      update: jest.fn(async () => notificationRecord({ isRead: true })),
      updateMany: jest.fn(async () => ({ count: 2 })),
      delete: jest.fn(async () => notificationRecord()),
    },
    task: {
      findMany: jest.fn(async (): Promise<unknown[]> => []),
      findFirst: jest.fn(async (): Promise<unknown | null> => null),
    },
    projectMember: {
      findUnique: jest.fn(async (): Promise<unknown | null> => ({ id: 'member-1' })),
      findMany: jest.fn(async (): Promise<unknown[]> => []),
    },
    $transaction: jest.fn(),
  };
  (prisma as { $transaction: unknown }).$transaction = transaction(prisma);
  const inApp = {
    deliver: jest.fn(async () => ({
      channel: 'in-app',
      delivered: true,
      notificationId: NOTIFICATION_ID,
    })),
  };
  const email = {
    deliver: jest.fn(async () => ({ channel: 'email', delivered: true })),
  };
  const events = { publishAsync: jest.fn(async () => undefined) };
  const correlation = correlationMock();
  const logger = loggerMock();
  const service = new NotificationService(
    prisma as unknown as PrismaService,
    configMock(),
    inApp as never,
    email as never,
    events as unknown as EventBusService,
    correlation,
    logger,
  );
  return { service, prisma, inApp, email, events, correlation, logger };
}

describe('notification payload safety', () => {
  it('allows only the declared keys and normalizes local action URLs', () => {
    const parsed = parseNotificationPayload(
      {
        title: 'Hello',
        message: 'World',
        actionUrl: `${FRONTEND_URL}/projects/${PROJECT_ID}/tasks/${TASK_ID}?tab=activity`,
        taskId: TASK_ID,
        commentPreview: 'x'.repeat(600),
        dueDate: '2026-01-01',
      },
      FRONTEND_URL,
    );
    expect(parsed).toMatchObject({
      title: 'Hello',
      actionUrl: `/projects/${PROJECT_ID}/tasks/${TASK_ID}?tab=activity`,
      taskId: TASK_ID,
      dueDate: '2026-01-01',
    });
    expect(parsed.commentPreview).toHaveLength(500);
  });

  it('rejects unknown keys, external URLs, malformed UUIDs and oversized text', () => {
    const base = { title: 'T', message: 'M', actionUrl: '/tasks' };
    expect(() => parseNotificationPayload({ ...base, password: 'secret' }, FRONTEND_URL)).toThrow(
      /not allowed/,
    );
    expect(() =>
      parseNotificationPayload({ ...base, actionUrl: 'https://evil.test/x' }, FRONTEND_URL),
    ).toThrow(/local/);
    expect(() => parseNotificationPayload({ ...base, taskId: 'not-a-uuid' }, FRONTEND_URL)).toThrow(
      /UUID/,
    );
    expect(() =>
      parseNotificationPayload({ ...base, message: 'x'.repeat(1001) }, FRONTEND_URL),
    ).toThrow(/exceeds/);
    expect(() => parseNotificationPayload([], FRONTEND_URL)).toThrow(/object/);
  });

  it('formats status labels and recognizes only the allowed notification types', () => {
    expect(formatStatus(TaskStatus.in_progress)).toBe('In Progress');
    expect(Object.values(NotificationType).every((type) => isNotificationType(type))).toBe(true);
    expect(isNotificationType('password_reset')).toBe(false);
  });
});

describe('notification email template', () => {
  it('escapes user input and builds a local action link', () => {
    const rendered = notificationTemplate(NotificationType.comment_mention, {
      userName: '<script>alert(1)</script>',
      title: 'Mention & more',
      message: 'See "this"',
      actionUrl: `/projects/${PROJECT_ID}/tasks/${TASK_ID}`,
    });
    expect(rendered.subject).toBe('Mention: Mention & more');
    expect(rendered.text).toContain('/projects/');
    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).toContain('&lt;script&gt;');
    expect(rendered.html).toContain('href="/projects/');
  });
});

describe('notification channels', () => {
  it('persists an in-app notification and returns its identifier', async () => {
    const prisma = { notification: { create: jest.fn(async () => ({ id: NOTIFICATION_ID })) } };
    const channel = new InAppNotificationChannel(prisma as unknown as PrismaService);
    const result = await channel.deliver({
      userId: USER_ID,
      type: NotificationType.due_soon,
      payload: { title: 'T', message: 'M', actionUrl: '/' },
    });
    expect(result).toEqual({
      channel: 'in-app',
      delivered: true,
      notificationId: NOTIFICATION_ID,
    });
  });

  it('queues email only when a recipient address exists', async () => {
    const emailQueue = { enqueueNotification: jest.fn(async () => undefined) };
    const channel = new EmailNotificationChannel(emailQueue as unknown as EmailQueueService);
    const delivery = {
      userId: USER_ID,
      type: NotificationType.task_assigned,
      payload: { title: 'T', message: 'M', actionUrl: '/tasks' },
    };
    await expect(channel.deliver(delivery)).resolves.toEqual({
      channel: 'email',
      delivered: false,
    });
    await expect(
      channel.deliver({ ...delivery, email: 'user@example.com', userName: 'User' }),
    ).resolves.toEqual({ channel: 'email', delivered: true });
    expect(emailQueue.enqueueNotification).toHaveBeenCalledWith({
      to: 'user@example.com',
      userName: 'User',
      type: NotificationType.task_assigned,
      title: 'T',
      message: 'M',
      actionUrl: '/tasks',
    });
  });
});

describe('NotificationService', () => {
  it('lists and counts only rows owned by the current user', async () => {
    const h = notificationHarness();
    const result = await h.service.list(USER_ID, {
      page: 2,
      pageSize: 5,
      type: NotificationType.task_assigned,
      unreadOnly: true,
    });
    expect(result.meta).toEqual({ total: 1, page: 2, pageSize: 5 });
    expect(h.prisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER_ID, type: NotificationType.task_assigned, isRead: false },
        skip: 5,
        take: 5,
      }),
    );
    await expect(h.service.unreadCount(USER_ID)).resolves.toBe(1);
    expect(h.prisma.notification.count).toHaveBeenCalledWith({
      where: { userId: USER_ID, isRead: false },
    });
  });

  it('marks one notification read, marks all read and deletes owned rows', async () => {
    const h = notificationHarness();
    h.prisma.notification.findFirst
      .mockResolvedValueOnce(notificationRecord())
      .mockResolvedValueOnce(notificationRecord());
    await expect(h.service.markRead(USER_ID, NOTIFICATION_ID)).resolves.toMatchObject({
      id: NOTIFICATION_ID,
      isRead: true,
    });
    expect(h.events.publishAsync).toHaveBeenCalledWith(
      expect.objectContaining({ type: DOMAIN_EVENTS.NOTIFICATION_READ }),
    );

    await expect(h.service.markAllRead(USER_ID)).resolves.toBe(2);
    await expect(h.service.delete(USER_ID, NOTIFICATION_ID)).resolves.toBeUndefined();
    expect(h.events.publishAsync).toHaveBeenCalledWith(
      expect.objectContaining({ type: DOMAIN_EVENTS.NOTIFICATION_DELETED }),
    );
  });

  it('rejects guessing another user notification identifiers', async () => {
    const h = notificationHarness();
    await expect(h.service.markRead(OTHER_ID, NOTIFICATION_ID)).rejects.toThrow(NotFoundException);
    await expect(h.service.delete(OTHER_ID, NOTIFICATION_ID)).rejects.toThrow(NotFoundException);
  });

  it('creates an in-app notification, queues email and emits creation events', async () => {
    const h = notificationHarness();
    const created = await h.service.create({
      userId: USER_ID,
      type: NotificationType.task_assigned,
      payload: {
        title: 'Assigned',
        message: 'You were assigned',
        actionUrl: `/projects/${PROJECT_ID}/tasks/${TASK_ID}`,
        taskId: TASK_ID,
      },
      email: 'user@example.com',
      userName: 'User',
    });
    expect(created?.id).toBe(NOTIFICATION_ID);
    expect(h.inApp.deliver).toHaveBeenCalledTimes(1);
    expect(h.email.deliver).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'user@example.com', notificationId: NOTIFICATION_ID }),
    );
    expect(h.events.publishAsync).toHaveBeenCalledWith(
      expect.objectContaining({ type: DOMAIN_EVENTS.NOTIFICATION_CREATED }),
    );
  });

  it('dedupes repeated notifications and logs email queue failures without losing the in-app row', async () => {
    const h = notificationHarness();
    const payload = {
      title: 'Assigned',
      message: 'You were assigned',
      actionUrl: `/projects/${PROJECT_ID}/tasks/${TASK_ID}`,
      taskId: TASK_ID,
    };
    await h.service.create({
      userId: USER_ID,
      type: NotificationType.task_assigned,
      payload,
      dedupe: { field: 'taskId', value: TASK_ID },
    });
    h.prisma.notification.findFirst.mockResolvedValueOnce({ id: NOTIFICATION_ID });
    await expect(
      h.service.create({
        userId: USER_ID,
        type: NotificationType.task_assigned,
        payload,
        dedupe: { field: 'taskId', value: TASK_ID },
      }),
    ).resolves.toBeNull();
    expect(h.inApp.deliver).toHaveBeenCalledTimes(1);

    h.email.deliver.mockRejectedValueOnce(new Error('queue down'));
    await expect(
      h.service.create({ userId: USER_ID, type: NotificationType.due_soon, payload }),
    ).resolves.toMatchObject({ id: NOTIFICATION_ID });
    expect(h.logger.warn).toHaveBeenCalled();
  });

  it('fans out recipients and returns the number actually created', async () => {
    const h = notificationHarness();
    h.prisma.notification.findFirst.mockResolvedValueOnce({ id: NOTIFICATION_ID });
    await expect(
      h.service.fanOut([
        {
          userId: USER_ID,
          type: NotificationType.task_assigned,
          payload: { title: 'T', message: 'M', actionUrl: '/tasks', taskId: TASK_ID },
        },
        {
          userId: USER_ID,
          type: NotificationType.task_assigned,
          payload: { title: 'T', message: 'M', actionUrl: '/tasks', taskId: TASK_ID },
          dedupe: { field: 'taskId', value: TASK_ID },
        },
      ]),
    ).resolves.toBe(1);
  });

  it('creates due-soon reminders for active assignees from the daily summary', async () => {
    const h = notificationHarness();
    h.prisma.task.findMany.mockResolvedValueOnce([
      {
        id: TASK_ID,
        projectId: PROJECT_ID,
        title: 'Task',
        dueDate: new Date('2026-01-02T00:00:00.000Z'),
        assignee: {
          id: USER_ID,
          email: 'user@example.com',
          firstName: 'Test',
          lastName: 'User',
          isActive: true,
          deletedAt: null,
        },
        project: { name: 'Project' },
      },
    ]);
    await expect(h.service.processDailySummary()).resolves.toBe(1);
    expect(h.inApp.deliver).toHaveBeenCalledWith(
      expect.objectContaining({ type: NotificationType.due_soon, userId: USER_ID }),
    );
  });

  it('processes due-soon events only for current members and active tasks', async () => {
    const h = notificationHarness();
    h.prisma.task.findFirst.mockResolvedValueOnce({
      id: TASK_ID,
      projectId: PROJECT_ID,
      title: 'Task',
      dueDate: new Date('2026-01-02T00:00:00.000Z'),
      assignee: {
        id: USER_ID,
        email: 'user@example.com',
        firstName: 'Test',
        lastName: 'User',
        isActive: true,
        deletedAt: null,
      },
      project: { name: 'Project' },
    });
    await h.service.processDueSoon({
      taskId: TASK_ID,
      projectId: PROJECT_ID,
      dueDate: '2026-01-02',
      jobId: 'job-1',
    });
    expect(h.inApp.deliver).toHaveBeenCalledWith(
      expect.objectContaining({ type: NotificationType.due_soon }),
    );

    h.prisma.projectMember.findUnique.mockResolvedValueOnce(null);
    await h.service.processDueSoon({
      taskId: TASK_ID,
      projectId: PROJECT_ID,
      dueDate: '2026-01-02',
      jobId: 'job-1',
    });
    expect(h.inApp.deliver).toHaveBeenCalledTimes(1);
  });

  it('uses list defaults and falls back safely for malformed stored payloads', async () => {
    const h = notificationHarness();
    h.prisma.notification.findMany.mockResolvedValueOnce([
      notificationRecord({ payload: { password: 'secret' } }),
    ]);
    const result = await h.service.list(USER_ID, {});
    expect(result.meta).toEqual({ total: 1, page: 1, pageSize: 20 });
    expect(h.prisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: USER_ID }, skip: 0, take: 20 }),
    );
    expect(result.items[0].payload).toEqual({
      title: 'Notification',
      message: 'Open DelFlow to review this update.',
      actionUrl: '/',
    });
  });

  it('does not republish already-read notifications or empty bulk updates', async () => {
    const h = notificationHarness();
    h.prisma.notification.findFirst.mockResolvedValueOnce(notificationRecord({ isRead: true }));
    await expect(h.service.markRead(USER_ID, NOTIFICATION_ID)).resolves.toMatchObject({
      isRead: true,
    });
    expect(h.prisma.notification.update).not.toHaveBeenCalled();
    expect(h.events.publishAsync).not.toHaveBeenCalled();

    h.prisma.notification.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(h.service.markAllRead(USER_ID)).resolves.toBe(0);
    expect(h.events.publishAsync).not.toHaveBeenCalled();
  });

  it('does not emit creation events when in-app persistence yields no identifier', async () => {
    const h = notificationHarness();
    h.inApp.deliver.mockResolvedValueOnce({ channel: 'in-app', delivered: true } as never);
    await expect(
      h.service.create({
        userId: USER_ID,
        type: NotificationType.due_soon,
        payload: { title: 'T', message: 'M', actionUrl: '/tasks' },
      }),
    ).resolves.toBeNull();
    expect(h.events.publishAsync).not.toHaveBeenCalled();
  });

  it('logs non-Error email queue failures without losing the notification', async () => {
    const h = notificationHarness();
    h.email.deliver.mockRejectedValueOnce('queue down');
    await expect(
      h.service.create({
        userId: USER_ID,
        type: NotificationType.due_soon,
        payload: { title: 'T', message: 'M', actionUrl: '/tasks' },
      }),
    ).resolves.toMatchObject({ id: NOTIFICATION_ID });
    expect(h.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('unknown error'),
      NotificationService.name,
    );
  });

  it('skips inactive assignees and normalizes missing due dates in daily summaries', async () => {
    const h = notificationHarness();
    const task = (overrides: Record<string, unknown>) => ({
      id: TASK_ID,
      projectId: PROJECT_ID,
      title: 'Task',
      dueDate: new Date('2026-01-02T00:00:00.000Z'),
      assignee: {
        id: USER_ID,
        email: 'user@example.com',
        firstName: 'Test',
        lastName: 'User',
        isActive: true,
        deletedAt: null,
      },
      project: { name: 'Project' },
      ...overrides,
    });
    h.prisma.task.findMany.mockResolvedValueOnce([
      task({ id: ACTOR_ID, assignee: null }),
      task({
        id: COMMENT_ID,
        assignee: { id: USER_ID, isActive: false, deletedAt: null },
      }),
      task({ id: TASK_ID, dueDate: null }),
    ]);
    await expect(h.service.processDailySummary()).resolves.toBe(1);
    expect(h.inApp.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ dueDate: 'unknown' }),
      }),
    );
  });

  it('ignores due-soon tasks without an active assignee', async () => {
    const h = notificationHarness();
    const event = {
      taskId: TASK_ID,
      projectId: PROJECT_ID,
      dueDate: '2026-01-02',
      jobId: 'job-1',
    };
    h.prisma.task.findFirst.mockResolvedValueOnce(null);
    await h.service.processDueSoon(event);
    h.prisma.task.findFirst.mockResolvedValueOnce({
      id: TASK_ID,
      projectId: PROJECT_ID,
      title: 'Task',
      dueDate: null,
      assignee: { id: USER_ID, isActive: false, deletedAt: null },
      project: { name: 'Project' },
    });
    await h.service.processDueSoon(event);
    expect(h.inApp.deliver).not.toHaveBeenCalled();
  });

  it('does not perform dedupe lookups for missing or mismatching fields', async () => {
    const h = notificationHarness();
    const base = { title: 'T', message: 'M', actionUrl: '/tasks' };
    await h.service.create({
      userId: USER_ID,
      type: NotificationType.task_assigned,
      payload: base,
      dedupe: { field: 'taskId', value: TASK_ID },
    });
    await h.service.create({
      userId: USER_ID,
      type: NotificationType.task_assigned,
      payload: { ...base, taskId: OTHER_ID },
      dedupe: { field: 'taskId', value: TASK_ID },
    });
    expect(h.prisma.notification.findFirst).not.toHaveBeenCalled();
  });
});

describe('NotificationEventListener', () => {
  function listenerHarness() {
    const events = new EventBusService();
    const prisma = {
      user: {
        findUnique: jest.fn(
          async (): Promise<unknown> => ({
            firstName: 'Project',
            lastName: 'Owner',
          }),
        ),
        findFirst: jest.fn(
          async (): Promise<unknown> => ({
            id: USER_ID,
            email: 'user@example.com',
            firstName: 'Test',
            lastName: 'User',
          }),
        ),
      },
      projectMember: {
        findUnique: jest.fn(async (): Promise<unknown> => ({ id: 'member-1' })),
        findMany: jest.fn(
          async (): Promise<unknown[]> => [
            {
              userId: USER_ID,
              user: { email: 'user@example.com', firstName: 'Test', lastName: 'User' },
            },
          ],
        ),
      },
    };
    const notifications = {
      create: jest.fn(async () => notificationRecord()),
      processDueSoon: jest.fn(async () => undefined),
    };
    const logger = loggerMock();
    const listener = new NotificationEventListener(
      events,
      prisma as unknown as PrismaService,
      notifications as unknown as NotificationService,
      logger,
    );
    listener.onApplicationBootstrap();
    return { events, prisma, notifications, logger, listener };
  }

  it('creates task assignment and status notifications for the current assignee', async () => {
    const h = listenerHarness();
    const base = {
      taskId: TASK_ID,
      projectId: PROJECT_ID,
      actorId: ACTOR_ID,
      taskTitle: 'Task',
      projectName: 'Project',
      assigneeId: USER_ID,
    };
    await h.events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.TASK_CREATED, { ...base, status: TaskStatus.todo }),
    );
    await h.events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.TASK_STATUS_CHANGED, {
        ...base,
        status: TaskStatus.done,
        previousStatus: TaskStatus.todo,
      }),
    );
    expect(h.notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: NotificationType.task_assigned, userId: USER_ID }),
    );
    expect(h.notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: NotificationType.task_status_changed, userId: USER_ID }),
    );
    h.listener.onModuleDestroy();
  });

  it('creates mention and project invite notifications for active members only', async () => {
    const h = listenerHarness();
    await h.events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.COMMENT_CREATED, {
        commentId: COMMENT_ID,
        taskId: TASK_ID,
        projectId: PROJECT_ID,
        actorId: ACTOR_ID,
        actorName: 'Project Owner',
        taskTitle: 'Task',
        projectName: 'Project',
        commentPreview: 'Hello',
        mentionUserIds: [ACTOR_ID, USER_ID],
      }),
    );
    await h.events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.PROJECT_MEMBER_ADDED, {
        projectId: PROJECT_ID,
        actorId: ACTOR_ID,
        userId: USER_ID,
        role: ProjectRole.contributor,
        projectName: 'Project',
      }),
    );
    expect(h.notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: NotificationType.comment_mention, userId: USER_ID }),
    );
    expect(h.notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: NotificationType.project_invite, userId: USER_ID }),
    );
    expect(h.prisma.projectMember.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ userId: { in: [USER_ID] } }) }),
    );
    h.listener.onModuleDestroy();
  });

  it('delegates due-soon events and logs listener failures without rejecting publication', async () => {
    const h = listenerHarness();
    const dueSoon = {
      taskId: TASK_ID,
      projectId: PROJECT_ID,
      dueDate: '2026-01-02',
      jobId: 'job-1',
    };
    await h.events.publishAsync(createDomainEvent(DOMAIN_EVENTS.TASK_DUE_SOON, dueSoon));
    expect(h.notifications.processDueSoon).toHaveBeenCalledWith(dueSoon);

    h.notifications.create.mockRejectedValueOnce(new Error('database down'));
    await expect(
      h.events.publishAsync(
        createDomainEvent(DOMAIN_EVENTS.TASK_CREATED, {
          taskId: TASK_ID,
          projectId: PROJECT_ID,
          actorId: ACTOR_ID,
          taskTitle: 'Task',
          projectName: 'Project',
          assigneeId: USER_ID,
        }),
      ),
    ).resolves.toBeUndefined();
    expect(h.logger.warn).toHaveBeenCalled();
    h.listener.onModuleDestroy();
  });
});

describe('ReminderSchedulerService', () => {
  function harness() {
    const events = new EventBusService();
    const queue = {
      add: jest.fn(async () => ({ id: 'job-1' })),
      remove: jest.fn(async () => undefined),
    };
    const queues = { get: jest.fn(() => queue), add: jest.fn(async () => ({ id: 'job-1' })) };
    const logger = loggerMock();
    const service = new ReminderSchedulerService(
      events,
      queues as unknown as QueueRegistryService,
      logger,
    );
    service.onApplicationBootstrap();
    return { events, queue, queues, logger, service };
  }

  const base = {
    taskId: TASK_ID,
    projectId: PROJECT_ID,
    actorId: ACTOR_ID,
    taskTitle: 'Task',
    projectName: 'Project',
  };

  it('schedules stable delayed due-soon jobs and removes stale ones', async () => {
    const h = harness();
    await h.events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.TASK_CREATED, {
        ...base,
        assigneeId: USER_ID,
        status: TaskStatus.todo,
        dueDate: '2099-01-02',
      }),
    );
    expect(h.queues.add).toHaveBeenCalledWith(
      'reminders',
      'due-soon',
      { taskId: TASK_ID, projectId: PROJECT_ID, dueDate: '2099-01-02' },
      expect.objectContaining({ jobId: `due:${TASK_ID}`, attempts: 5 }),
    );
    expect(h.queue.remove).toHaveBeenCalledWith(`due:${TASK_ID}`);

    await h.events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.TASK_DELETED, { ...base, status: TaskStatus.todo }),
    );
    expect(h.queue.remove).toHaveBeenCalledTimes(2);
    h.service.onModuleDestroy();
  });

  it('does not schedule reminders without a due date or for completed tasks', async () => {
    const h = harness();
    await h.events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.TASK_UPDATED, { ...base, status: TaskStatus.todo }),
    );
    await h.events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.TASK_UPDATED, {
        ...base,
        status: TaskStatus.done,
        dueDate: '2099-01-02',
      }),
    );
    expect(h.queues.add).not.toHaveBeenCalled();
    h.service.onModuleDestroy();
  });

  it('logs scheduling failures without rejecting event publication', async () => {
    const h = harness();
    h.queues.add.mockRejectedValueOnce(new Error('redis down'));
    await expect(
      h.events.publishAsync(
        createDomainEvent(DOMAIN_EVENTS.TASK_CREATED, {
          ...base,
          status: TaskStatus.todo,
          dueDate: '2099-01-02',
        }),
      ),
    ).resolves.toBeUndefined();
    expect(h.logger.warn).toHaveBeenCalled();
    h.service.onModuleDestroy();
  });

  it('ignores invalid due dates and clamps past due dates to an immediate delay', async () => {
    const h = harness();
    await h.events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.TASK_UPDATED, {
        ...base,
        status: TaskStatus.todo,
        dueDate: 'not-a-date',
      }),
    );
    expect(h.queues.add).not.toHaveBeenCalled();

    await h.events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.TASK_UPDATED, {
        ...base,
        status: TaskStatus.todo,
        dueDate: '2020-01-02',
      }),
    );
    expect(h.queues.add).toHaveBeenCalledWith(
      'reminders',
      'due-soon',
      expect.objectContaining({ dueDate: '2020-01-02' }),
      expect.objectContaining({ delay: 0 }),
    );
    h.service.onModuleDestroy();
  });

  it('logs non-Error scheduling failures', async () => {
    const h = harness();
    h.queues.add.mockRejectedValueOnce('redis down');
    await expect(
      h.events.publishAsync(
        createDomainEvent(DOMAIN_EVENTS.TASK_CREATED, {
          ...base,
          status: TaskStatus.todo,
          dueDate: '2099-01-02',
        }),
      ),
    ).resolves.toBeUndefined();
    expect(h.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('unknown error'),
      ReminderSchedulerService.name,
    );
    h.service.onModuleDestroy();
  });
});

describe('notification job validation', () => {
  it('accepts only the five notification types and local action paths', async () => {
    const { validateOrReject } = await import('class-validator');
    const { plainToInstance } = await import('class-transformer');
    const job = plainToInstance(NotificationEmailJob, {
      to: 'user@example.com',
      userName: 'User',
      type: NotificationType.task_assigned,
      title: 'Task',
      message: 'Assigned',
      actionUrl: '/tasks',
    });
    await expect(validateOrReject(job)).resolves.toBeUndefined();

    const invalid = plainToInstance(NotificationEmailJob, {
      to: 'not-email',
      userName: 'User',
      type: 'password_reset',
      title: 'Task',
      message: 'Assigned',
      actionUrl: 'https://evil.test',
    });
    await expect(validateOrReject(invalid)).rejects.toBeDefined();
  });
});
