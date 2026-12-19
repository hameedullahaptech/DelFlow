import {
  BadRequestException,
  ForbiddenException,
  GoneException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JobStatus, NotificationType, TaskPriority, TaskStatus } from '@prisma/client';
import { createHash } from 'node:crypto';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { PERMISSIONS_KEY } from '../src/common/decorators/require-permissions.decorator';
import type { CorrelationContextService } from '../src/common/services/correlation-context.service';
import type { JsonLoggerService } from '../src/common/utils/json-logger.service';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import { DOMAIN_EVENTS } from '../src/events/domain-events';
import { EventBusService } from '../src/events/event-bus.service';
import type { StorageService } from '../src/modules/attachments/storage.service';
import type { CacheService } from '../src/modules/cache/cache.service';
import type { NotificationService } from '../src/modules/notification/notification.service';
import { parseNotificationPayload } from '../src/modules/notification/notification-payload';
import {
  BASELINE_PERMISSION_KEYS,
  PERMISSION_KEYS,
} from '../src/modules/permissions/permission.catalog';
import type { ProjectAccessService } from '../src/modules/projects/project-access.service';
import { CreateReportExportDto } from '../src/modules/reports/dto/reports.dto';
import { toCsv, toPdf } from '../src/modules/reports/report-generator';
import { ReportsService } from '../src/modules/reports/reports.service';
import { SearchQueryDto as SearchQuery } from '../src/modules/search/dto/search.dto';
import { SearchCacheListener } from '../src/modules/search/search-cache.listener';
import { SearchService } from '../src/modules/search/search.service';
import type { PostgresSearchProvider } from '../src/modules/search/postgres-search.provider';
import { isValidSettingValue, SettingsService } from '../src/modules/settings/settings.service';
import { SETTING_KEYS } from '../src/modules/settings/dto/settings.dto';
import { SettingsController } from '../src/modules/settings/settings.controller';
import type { QueueRegistryService } from '../src/queues/queue-registry.service';
import { QUEUE_NAMES } from '../src/queues/queue.constants';
import type { WorkerManagerService } from '../src/queues/worker-manager.service';
import { ReportExportRegistrar } from '../src/workers/report-export.registrar';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '22222222-2222-4222-8222-222222222222';
const PROJECT_ID = '33333333-3333-4333-8333-333333333333';
const TASK_ID = '44444444-4444-4444-8444-444444444444';
const EXPORT_ID = '55555555-5555-4555-8555-555555555555';
const COMMENT_ID = '66666666-6666-4666-8666-666666666666';
const FRONTEND_URL = 'http://localhost:3000';

function loggerMock(): JsonLoggerService {
  return {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  } as unknown as JsonLoggerService;
}

function correlationMock(): CorrelationContextService {
  return {
    getId: jest.fn(() => 'request-1'),
    createId: jest.fn(() => 'request-1'),
    runWithId: jest.fn(async (_id: string, callback: () => unknown) => callback()),
    toJobHeaders: jest.fn(() => ({ requestId: 'request-1' })),
  } as unknown as CorrelationContextService;
}

function transaction(prisma: Record<string, unknown>) {
  return jest.fn(async (input: unknown) => {
    if (Array.isArray(input)) return Promise.all(input);
    return (input as (tx: Record<string, unknown>) => Promise<unknown>)(prisma);
  });
}

function reportRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: EXPORT_ID,
    userId: USER_ID,
    projectId: PROJECT_ID,
    format: 'csv',
    status: JobStatus.waiting,
    filters: {
      from: '2026-01-01',
      to: '2026-01-05',
      status: 'all',
      priority: 'all',
      assigneeId: null,
    },
    idempotencyKey: 'key',
    rowCount: null,
    fileKey: null,
    expiresAt: new Date('2026-01-11T00:00:00.000Z'),
    requestedAt: new Date('2026-01-10T00:00:00.000Z'),
    completedAt: null,
    errorMessage: null,
    ...overrides,
  };
}

function reportsHarness() {
  const prisma = {
    project: {
      findFirst: jest.fn(async () => ({
        id: PROJECT_ID,
        name: 'Website redesign',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      })),
      findUnique: jest.fn(async () => ({ name: 'Website redesign' })),
    },
    task: {
      findMany: jest.fn(async (): Promise<unknown[]> => []),
    },
    auditLog: {
      findMany: jest.fn(async (): Promise<unknown[]> => []),
    },
    projectMember: {
      findMany: jest.fn(async (): Promise<unknown[]> => []),
      findUnique: jest.fn(async () => ({ user: { isActive: true, deletedAt: null } })),
    },
    reportExport: {
      findFirst: jest.fn(async (): Promise<unknown> => null),
      findUnique: jest.fn(async (): Promise<unknown> => reportRecord()),
      findMany: jest.fn(async (): Promise<unknown[]> => []),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        ...reportRecord(),
        ...data,
        id: EXPORT_ID,
      })),
      update: jest.fn(async () => reportRecord()),
    },
    user: {
      findUnique: jest.fn(async () => ({
        email: 'member@example.test',
        firstName: 'Project',
        lastName: 'Member',
        isActive: true,
        deletedAt: null,
      })),
    },
    $transaction: jest.fn(),
  };
  (prisma as { $transaction: unknown }).$transaction = transaction(prisma);

  const access = {
    assertMember: jest.fn(async () => ({ role: 'viewer' })),
  };
  const queues = { add: jest.fn(async () => ({ id: EXPORT_ID })) };
  const storage = {
    put: jest.fn(async () => undefined),
    read: jest.fn(async () => Buffer.from('id,title\r\n', 'utf8')),
    delete: jest.fn(async () => undefined),
  };
  const notifications = { create: jest.fn(async () => null) };
  const service = new ReportsService(
    prisma as unknown as PrismaService,
    access as unknown as ProjectAccessService,
    queues as unknown as QueueRegistryService,
    storage as unknown as StorageService,
    notifications as unknown as NotificationService,
    loggerMock(),
  );
  return { service, prisma, access, queues, storage, notifications };
}

describe('report serializers', () => {
  it('escapes CSV cells and emits a readable PDF baseline', () => {
    const csv = toCsv([
      { id: '1', title: 'a,b' },
      { id: '2', title: 'quote "here"' },
    ]);
    expect(csv.toString('utf8')).toContain('"a,b"');
    expect(csv.toString('utf8')).toContain('"quote ""here"""');

    const pdf = toPdf('Report', [{ id: '1', title: 'ok' }]);
    expect(pdf.subarray(0, 8).toString('latin1')).toContain('%PDF-1.4');
    expect(pdf.toString('latin1')).toContain('%%EOF');
  });
});

describe('ReportsService', () => {
  afterEach(() => jest.useRealTimers());

  it('derives summary metrics from real tasks and durable status transitions', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-01-10T12:00:00.000Z'));
    const h = reportsHarness();
    h.prisma.task.findMany.mockResolvedValueOnce([
      {
        id: TASK_ID,
        title: 'Ship login',
        status: TaskStatus.done,
        priority: TaskPriority.high,
        assigneeId: USER_ID,
        dueDate: new Date('2026-01-05T00:00:00.000Z'),
        completedAt: new Date('2026-01-02T10:00:00.000Z'),
        createdAt: new Date('2026-01-01T10:00:00.000Z'),
        assignee: { id: USER_ID, firstName: 'Project', lastName: 'Member', email: 'm@x.test' },
      },
      {
        id: '44444444-4444-4444-8444-444444444445',
        title: 'Late task',
        status: TaskStatus.todo,
        priority: TaskPriority.medium,
        assigneeId: null,
        dueDate: new Date('2026-01-03T00:00:00.000Z'),
        completedAt: null,
        createdAt: new Date('2026-01-01T12:00:00.000Z'),
        assignee: null,
      },
    ]);
    h.prisma.auditLog.findMany.mockResolvedValueOnce([
      {
        id: '77777777-7777-4777-8777-777777777777',
        createdAt: new Date('2026-01-02T10:00:00.000Z'),
        oldData: { status: TaskStatus.todo },
        newData: { status: TaskStatus.done },
      },
    ]);
    h.prisma.projectMember.findMany.mockResolvedValueOnce([
      {
        userId: USER_ID,
        user: { firstName: 'Project', lastName: 'Member', email: 'm@x.test' },
      },
    ]);

    const summary = await h.service.summary(PROJECT_ID, USER_ID, {});
    expect(h.access.assertMember).toHaveBeenCalledWith(PROJECT_ID, USER_ID);
    expect(summary.totals).toEqual({
      tasks: 2,
      completed: 1,
      open: 1,
      overdue: 1,
      completionRate: 50,
    });
    expect(summary.history.statusTransitionsAvailable).toBe(true);
    expect(summary.completionOverTime.at(-1)?.completed).toBe(1);
    expect(summary.burndown.at(-1)?.ideal).toBe(0);
    expect(summary.workload).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ userId: USER_ID, name: 'Project Member' }),
      ]),
    );
    expect(summary.overdueTasks).toHaveLength(1);
  });

  it('reports unavailable history instead of fabricating completion events', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-01-10T12:00:00.000Z'));
    const h = reportsHarness();
    h.prisma.task.findMany.mockResolvedValueOnce([
      {
        id: TASK_ID,
        title: 'Done without audit',
        status: TaskStatus.done,
        priority: TaskPriority.medium,
        assigneeId: null,
        dueDate: null,
        completedAt: new Date('2026-01-02T10:00:00.000Z'),
        createdAt: new Date('2026-01-01T10:00:00.000Z'),
        assignee: null,
      },
    ]);
    const summary = await h.service.summary(PROJECT_ID, USER_ID, {
      from: '2026-01-01',
      to: '2026-01-05',
    });
    expect(summary.history.statusTransitionsAvailable).toBe(false);
    expect(summary.history.note).toMatch(/No status-transition audit history/);
    expect(summary.completionOverTime.at(-1)?.completed).toBe(1);
  });

  it('requires project membership for summary reads', async () => {
    const h = reportsHarness();
    h.access.assertMember.mockRejectedValueOnce(new ForbiddenException());
    await expect(h.service.summary(PROJECT_ID, USER_ID, {})).rejects.toThrow(ForbiddenException);
  });

  it('always queues exports and collapses active duplicates', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-01-10T12:00:00.000Z'));
    const h = reportsHarness();
    const result = await h.service.createExport(PROJECT_ID, USER_ID, {
      format: 'csv',
      from: '2026-01-01',
      to: '2026-01-05',
    });
    expect(h.queues.add).toHaveBeenCalledWith(
      QUEUE_NAMES.REPORTS,
      'generate-export',
      expect.objectContaining({ reportExportId: EXPORT_ID, projectId: PROJECT_ID }),
      { jobId: EXPORT_ID },
    );
    expect(result).toMatchObject({ jobId: EXPORT_ID, status: 'waiting', format: 'csv' });
  });

  it('returns an existing active job for a duplicate export request', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-01-10T12:00:00.000Z'));
    const h = reportsHarness();
    h.prisma.reportExport.findFirst.mockResolvedValueOnce(reportRecord());
    await h.service.createExport(PROJECT_ID, USER_ID, { format: 'csv' });
    expect(h.queues.add).not.toHaveBeenCalled();
  });

  it('marks an export failed when queueing fails', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-01-10T12:00:00.000Z'));
    const h = reportsHarness();
    h.queues.add.mockRejectedValueOnce(new Error('redis unavailable'));
    await expect(h.service.createExport(PROJECT_ID, USER_ID, { format: 'pdf' })).rejects.toThrow(
      'redis unavailable',
    );
    expect(h.prisma.reportExport.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: JobStatus.failed }) }),
    );
  });

  it('scopes status and download to the requester', async () => {
    const h = reportsHarness();
    h.prisma.reportExport.findFirst.mockResolvedValueOnce(null);
    await expect(h.service.getExport(EXPORT_ID, USER_ID)).rejects.toThrow(NotFoundException);
    expect(h.prisma.reportExport.findFirst).toHaveBeenCalledWith({
      where: { id: EXPORT_ID, userId: USER_ID },
    });

    const response = { setHeader: jest.fn(), send: jest.fn() };
    h.prisma.reportExport.findFirst.mockResolvedValueOnce(
      reportRecord({ status: JobStatus.completed, fileKey: `reports/${EXPORT_ID}.csv` }),
    );
    await h.service.downloadExport(EXPORT_ID, USER_ID, response as never);
    expect(h.storage.read).toHaveBeenCalledWith(`reports/${EXPORT_ID}.csv`);
    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      expect.stringContaining('attachment; filename='),
    );
  });

  it('refuses downloads for incomplete or expired exports', async () => {
    const h = reportsHarness();
    h.prisma.reportExport.findFirst.mockResolvedValueOnce(reportRecord());
    await expect(
      h.service.downloadExport(EXPORT_ID, USER_ID, {
        setHeader: jest.fn(),
        send: jest.fn(),
      } as never),
    ).rejects.toThrow(GoneException);

    h.prisma.reportExport.findFirst.mockResolvedValueOnce(
      reportRecord({ status: JobStatus.completed, fileKey: `reports/${EXPORT_ID}.csv` }),
    );
    h.storage.read.mockRejectedValueOnce(new ServiceUnavailableException());
    await expect(
      h.service.downloadExport(EXPORT_ID, USER_ID, {
        setHeader: jest.fn(),
        send: jest.fn(),
      } as never),
    ).rejects.toThrow(ServiceUnavailableException);
  });

  it('generates once, notifies the requester and is idempotent after completion', async () => {
    const h = reportsHarness();
    h.prisma.task.findMany.mockResolvedValueOnce([
      {
        id: TASK_ID,
        title: 'Exported task',
        description: null,
        status: TaskStatus.done,
        priority: TaskPriority.medium,
        dueDate: null,
        completedAt: new Date('2026-01-02T00:00:00.000Z'),
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        assignee: null,
      },
    ]);
    const result = await h.service.generate(EXPORT_ID);
    expect(result).toEqual({ rowCount: 1, format: 'csv' });
    expect(h.storage.put).toHaveBeenCalledWith(`reports/${EXPORT_ID}.csv`, expect.any(Buffer));
    expect(h.notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        type: NotificationType.report_ready,
        payload: expect.objectContaining({ reportExportId: EXPORT_ID, reportFormat: 'csv' }),
      }),
    );
    expect(h.prisma.reportExport.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: JobStatus.completed }) }),
    );

    h.prisma.reportExport.findUnique.mockResolvedValueOnce(
      reportRecord({
        status: JobStatus.completed,
        rowCount: 1,
        fileKey: `reports/${EXPORT_ID}.csv`,
      }),
    );
    await h.service.generate(EXPORT_ID);
    expect(h.storage.put).toHaveBeenCalledTimes(1);
  });

  it('marks the export failed when storage upload fails', async () => {
    const h = reportsHarness();
    h.storage.put.mockRejectedValueOnce(new Error('object storage unavailable'));
    await expect(h.service.generate(EXPORT_ID)).rejects.toThrow('object storage unavailable');
    expect(h.prisma.reportExport.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: JobStatus.failed }) }),
    );
  });
});

describe('ReportExportRegistrar', () => {
  it('registers only the reports processor and mirrors terminal failures', async () => {
    let processor: ((job: unknown) => Promise<unknown>) | undefined;
    let failed: ((event: unknown) => void) | undefined;
    const workers = {
      registerProcessor: jest.fn((_name: string, callback: (job: unknown) => Promise<unknown>) => {
        processor = callback;
      }),
    };
    const queues = {
      onFailed: jest.fn((_name: string, callback: (event: unknown) => void) => {
        failed = callback;
      }),
    };
    const reports = {
      generate: jest.fn(async () => ({ rowCount: 1, format: 'csv' })),
      markFailed: jest.fn(async () => undefined),
    };
    new ReportExportRegistrar(
      workers as unknown as WorkerManagerService,
      queues as unknown as QueueRegistryService,
      reports as unknown as ReportsService,
      loggerMock(),
    ).onModuleInit();

    expect(workers.registerProcessor).toHaveBeenCalledWith(
      QUEUE_NAMES.REPORTS,
      expect.any(Function),
    );
    await processor?.({ name: 'generate-export', data: { reportExportId: EXPORT_ID } });
    expect(reports.generate).toHaveBeenCalledWith(EXPORT_ID);

    failed?.({
      jobId: EXPORT_ID,
      failedReason: 'generation failed',
      queue: QUEUE_NAMES.REPORTS,
    });
    await Promise.resolve();
    expect(reports.markFailed).toHaveBeenCalledWith(EXPORT_ID, 'generation failed');
  });
});

function searchHarness() {
  const provider = {
    searchProjects: jest.fn(
      async (): Promise<{ items: unknown[]; total: number }> => ({
        items: [],
        total: 0,
      }),
    ),
    searchTasks: jest.fn(
      async (): Promise<{ items: unknown[]; total: number }> => ({
        items: [],
        total: 0,
      }),
    ),
    searchComments: jest.fn(
      async (): Promise<{ items: unknown[]; total: number }> => ({
        items: [],
        total: 0,
      }),
    ),
  };
  const cache = {
    get: jest.fn(async (_key: string): Promise<unknown> => null),
    set: jest.fn(async (_key: string, _value: unknown, _ttl: number): Promise<void> => undefined),
    exists: jest.fn(async (_key: string): Promise<boolean> => false),
    delete: jest.fn(async (_key: string): Promise<void> => undefined),
    deleteByPrefix: jest.fn(async (_prefix: string): Promise<number> => 3),
  };
  const access = { assertMember: jest.fn(async () => ({})) };
  const service = new SearchService(
    provider as unknown as PostgresSearchProvider,
    cache as unknown as CacheService,
    access as unknown as ProjectAccessService,
    loggerMock(),
  );
  return { service, provider, cache, access };
}

describe('SearchService', () => {
  it('uses one abstraction for grouped, bounded results and a user-scoped cache key', async () => {
    const h = searchHarness();
    h.provider.searchProjects.mockResolvedValueOnce({
      items: [{ id: PROJECT_ID, name: 'Login project', description: null }],
      total: 1,
    });
    h.provider.searchTasks.mockResolvedValueOnce({
      items: [
        {
          id: TASK_ID,
          title: 'Login task',
          description: null,
          projectId: PROJECT_ID,
          projectName: 'Login project',
          status: TaskStatus.todo,
          priority: TaskPriority.medium,
        },
      ],
      total: 2,
    });
    h.provider.searchComments.mockResolvedValueOnce({
      items: [{ id: COMMENT_ID, taskId: TASK_ID, projectId: PROJECT_ID, preview: 'login note' }],
      total: 3,
    });

    const response = await h.service.search(USER_ID, {
      q: '  Login   FLOW ',
      page: 2,
      limit: 10,
    } as SearchQuery);
    expect(response.normalizedQuery).toBe('login flow');
    expect(response.meta).toEqual({ total: 6, page: 2, pageSize: 10 });
    expect(response.projects[0]).toMatchObject({ type: 'project', name: 'Login project' });
    expect(response.tasks[0]).toMatchObject({ type: 'task', title: 'Login task' });
    expect(response.comments[0]).toMatchObject({ type: 'comment', preview: 'login note' });
    expect(h.provider.searchTasks).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: USER_ID,
        normalizedQuery: 'login flow',
        limit: 10,
        offset: 10,
      }),
    );
    const userHash = createHash('sha256').update(USER_ID).digest('hex').slice(0, 16);
    expect(h.cache.set).toHaveBeenCalledWith(
      expect.stringContaining(`search:${userHash}:`),
      response,
      30,
    );
  });

  it('rejects whitespace-only queries before any cache access', async () => {
    const h = searchHarness();
    await expect(h.service.search(USER_ID, { q: '   ' } as SearchQuery)).rejects.toThrow(
      BadRequestException,
    );
    expect(h.cache.get).not.toHaveBeenCalled();
    expect(h.cache.set).not.toHaveBeenCalled();
    expect(h.provider.searchProjects).not.toHaveBeenCalled();
    expect(h.provider.searchTasks).not.toHaveBeenCalled();
    expect(h.provider.searchComments).not.toHaveBeenCalled();
  });

  it('serves valid cached results without re-querying the database', async () => {
    const h = searchHarness();
    const cached = {
      query: 'login',
      normalizedQuery: 'login',
      meta: { total: 1, page: 1, pageSize: 20 },
      projects: [],
      tasks: [],
      comments: [],
    };
    h.cache.get.mockResolvedValueOnce(cached);
    await expect(h.service.search(USER_ID, { q: 'login' } as SearchQuery)).resolves.toEqual(cached);
    expect(h.provider.searchProjects).not.toHaveBeenCalled();
    expect(h.provider.searchTasks).not.toHaveBeenCalled();
  });

  it('uses distinct cache identities for distinct users', async () => {
    const h = searchHarness();
    await h.service.search(USER_ID, { q: 'login' } as SearchQuery);
    await h.service.search(OTHER_USER_ID, { q: 'login' } as SearchQuery);
    const keys = h.cache.set.mock.calls.map((call) => call[0] as string);
    expect(new Set(keys).size).toBe(2);
  });

  it('enforces project scope and restricts the Kanban quick filter to tasks', async () => {
    const h = searchHarness();
    await h.service.search(USER_ID, { q: 'login', type: ['task', 'comment'] } as SearchQuery, {
      projectId: PROJECT_ID,
      tasksOnly: true,
    });
    expect(h.access.assertMember).toHaveBeenCalledWith(PROJECT_ID, USER_ID);
    expect(h.provider.searchTasks).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: PROJECT_ID }),
    );
    expect(h.provider.searchProjects).not.toHaveBeenCalled();
    expect(h.provider.searchComments).not.toHaveBeenCalled();
  });

  it('invalidates cached searches and degrades safely when Redis fails', async () => {
    const h = searchHarness();
    await expect(h.service.invalidateCache()).resolves.toBe(3);
    expect(h.cache.deleteByPrefix).toHaveBeenCalledWith('search:');
    h.cache.deleteByPrefix.mockRejectedValueOnce(new Error('redis down'));
    await expect(h.service.invalidateCache()).resolves.toBe(0);
  });
});

describe('SearchCacheListener', () => {
  it('subscribes to mutating domain events and unsubscribes on shutdown', () => {
    const unsubscribe = jest.fn();
    const subscribe = jest.fn(() => unsubscribe);
    const service = { invalidateCache: jest.fn(async () => 1) };
    const listener = new SearchCacheListener(
      { subscribe } as unknown as EventBusService,
      service as unknown as SearchService,
      loggerMock(),
    );
    listener.onApplicationBootstrap();
    expect(subscribe).toHaveBeenCalledTimes(10);
    listener.onModuleDestroy();
    expect(unsubscribe).toHaveBeenCalledTimes(10);
  });
});

interface StoredSetting {
  id: string;
  scope: string;
  userId: string | null;
  key: string;
  value: unknown;
}

function settingsHarness(initial: Omit<StoredSetting, 'id'>[] = []) {
  const rows: StoredSetting[] = initial.map((row, index) => ({
    id: `row-${index + 1}`,
    ...row,
  }));
  const prisma = {
    setting: {
      findMany: jest.fn(async (args: { where: { scope: string; userId: string | null } }) =>
        rows
          .filter(
            (row) => row.scope === args.where.scope && row.userId === (args.where.userId ?? null),
          )
          .map((row) => ({ key: row.key, value: row.value })),
      ),
      findFirst: jest.fn(
        async (args: { where: { scope: string; userId: string | null; key: string } }) =>
          rows.find(
            (row) =>
              row.scope === args.where.scope &&
              row.userId === (args.where.userId ?? null) &&
              row.key === args.where.key,
          ) ?? null,
      ),
      create: jest.fn(async (args: { data: Omit<StoredSetting, 'id'> }) => {
        const row = { id: `row-${rows.length + 1}`, ...args.data };
        rows.push(row);
        return row;
      }),
      update: jest.fn(async (args: { where: { id: string }; data: { value: unknown } }) => {
        const row = rows.find((item) => item.id === args.where.id);
        if (row) row.value = args.data.value;
        return row;
      }),
    },
    $transaction: jest.fn(),
  };
  (prisma as { $transaction: unknown }).$transaction = jest.fn(
    async (callback: (tx: Record<string, unknown>) => Promise<unknown>) => callback(prisma),
  );
  const events = { publishAsync: jest.fn(async (_event: unknown): Promise<void> => undefined) };
  const service = new SettingsService(
    prisma as unknown as PrismaService,
    events as unknown as EventBusService,
    correlationMock(),
  );
  return { service, prisma, events, rows };
}

describe('SettingsService', () => {
  it('returns typed defaults and ignores malformed stored values', async () => {
    const h = settingsHarness([
      { scope: 'user', userId: USER_ID, key: SETTING_KEYS.THEME, value: 'dark' },
      { scope: 'user', userId: USER_ID, key: SETTING_KEYS.PAGE_SIZE, value: 'not-a-number' },
    ]);
    await expect(h.service.getUserSettings(USER_ID)).resolves.toEqual({
      notifications: { emailEnabled: true, inAppEnabled: true, dueSoonReminders: true },
      theme: 'dark',
      defaults: { taskView: 'list', pageSize: 20 },
    });
  });

  it('writes only user-scoped keys and audits without recording setting values', async () => {
    const h = settingsHarness();
    const result = await h.service.updateUserSettings(
      USER_ID,
      {
        theme: 'dark',
        notifications: { emailEnabled: false },
        defaults: { pageSize: 50 },
      },
      USER_ID,
    );
    expect(result).toMatchObject({
      theme: 'dark',
      notifications: { emailEnabled: false },
      defaults: { pageSize: 50 },
    });
    expect(h.prisma.setting.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          scope: 'user',
          userId: USER_ID,
          key: 'theme',
          value: 'dark',
        }),
      }),
    );
    expect(h.events.publishAsync).toHaveBeenCalledTimes(1);
    const event = h.events.publishAsync.mock.calls[0]?.[0] as {
      type: string;
      payload: Record<string, unknown>;
    };
    expect(event.type).toBe(DOMAIN_EVENTS.AUDIT_RECORDED);
    expect(event.payload).toMatchObject({
      actorId: USER_ID,
      module: 'settings',
      action: 'settings.user.updated',
    });
    expect(JSON.stringify(event.payload)).not.toContain('dark');
  });

  it('isolates system settings from user settings', async () => {
    const h = settingsHarness([
      { scope: 'user', userId: USER_ID, key: SETTING_KEYS.THEME, value: 'dark' },
    ]);
    await h.service.updateSystemSettings({ theme: 'light' }, OTHER_USER_ID);
    expect(h.prisma.setting.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ scope: 'system', userId: null, key: 'theme' }),
      }),
    );
    expect(h.prisma.setting.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { scope: 'system', userId: null } }),
    );
    await expect(h.service.getSystemSettings()).resolves.toMatchObject({ theme: 'light' });
  });

  it('rejects invalid values and secret-looking keys at the service boundary', async () => {
    const h = settingsHarness();
    await expect(
      h.service.updateUserSettings(USER_ID, { theme: 'neon' as never }, USER_ID),
    ).rejects.toThrow(BadRequestException);
    expect(isValidSettingValue('password' as never, 'secret')).toBe(false);
    expect(isValidSettingValue(SETTING_KEYS.PAGE_SIZE, 100)).toBe(true);
  });
});

describe('Phase 4 DTO and permission contracts', () => {
  it('rejects invalid report export formats and date shapes', async () => {
    const dto = plainToInstance(CreateReportExportDto, {
      format: 'xlsx',
      from: '01/01/2026',
    });
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['format', 'from']),
    );
  });

  it('transforms comma-separated search types with bounded pagination', async () => {
    const dto = plainToInstance(SearchQuery, {
      q: 'login',
      type: 'task,project',
      page: '2',
      limit: '10',
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.type).toEqual(['task', 'project']);
    expect(dto.page).toBe(2);

    const invalid = plainToInstance(SearchQuery, { q: 'login', type: 'secret', limit: 999 });
    const errors = await validate(invalid);
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['type', 'limit']),
    );
  });

  it('normalizes search q and rejects empty, whitespace-only and overlong values', async () => {
    const trimmed = plainToInstance(SearchQuery, { q: '  Login   FLOW  ' });
    expect(trimmed.q).toBe('Login   FLOW');
    expect(await validate(trimmed)).toHaveLength(0);

    for (const input of [{}, { q: '' }, { q: '   ' }]) {
      const invalid = plainToInstance(SearchQuery, input);
      const errors = await validate(invalid);
      expect(errors.map((error) => error.property)).toContain('q');
    }

    const maximum = plainToInstance(SearchQuery, { q: 'x'.repeat(200) });
    expect(await validate(maximum)).toHaveLength(0);
    const excessive = plainToInstance(SearchQuery, { q: 'x'.repeat(201) });
    expect((await validate(excessive)).map((error) => error.property)).toContain('q');

    const injection = plainToInstance(SearchQuery, { q: "' OR 1=1 --" });
    expect(injection.q).toBe("' OR 1=1 --");
    expect(await validate(injection)).toHaveLength(0);
  });

  it('keeps system GET on settings:read and system PATCH on settings:update', () => {
    expect(Reflect.getMetadata(PERMISSIONS_KEY, SettingsController.prototype.getSystem)).toEqual([
      'settings:read',
    ]);
    expect(Reflect.getMetadata(PERMISSIONS_KEY, SettingsController.prototype.updateSystem)).toEqual(
      ['settings:update'],
    );
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, SettingsController.prototype.getMe),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, SettingsController.prototype.updateMe),
    ).toBeUndefined();
  });

  it('exposes reports and search to baseline roles but not system settings', () => {
    expect(BASELINE_PERMISSION_KEYS).toContain(PERMISSION_KEYS.REPORTS_READ);
    expect(BASELINE_PERMISSION_KEYS).toContain(PERMISSION_KEYS.REPORTS_EXPORT);
    expect(BASELINE_PERMISSION_KEYS).toContain(PERMISSION_KEYS.SEARCH_READ);
    expect(BASELINE_PERMISSION_KEYS).not.toContain(PERMISSION_KEYS.SETTINGS_READ);
    expect(BASELINE_PERMISSION_KEYS).not.toContain(PERMISSION_KEYS.SETTINGS_UPDATE);
  });

  it('allows the report-ready notification payload contract', () => {
    const parsed = parseNotificationPayload(
      {
        title: 'Report export ready',
        message: 'The CSV export is ready.',
        actionUrl: `${FRONTEND_URL}/projects/${PROJECT_ID}/reports`,
        projectId: PROJECT_ID,
        reportExportId: EXPORT_ID,
        reportFormat: 'csv',
      },
      FRONTEND_URL,
    );
    expect(parsed).toMatchObject({ reportExportId: EXPORT_ID, reportFormat: 'csv' });
  });
});
