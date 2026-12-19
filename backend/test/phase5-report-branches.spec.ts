import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { JobStatus, TaskStatus } from '@prisma/client';
import { ReportsService } from '../src/modules/reports/reports.service';

const EXPORT_ID = 'export-1';
const PROJECT_ID = 'project-1';
const USER_ID = 'user-1';

function loggerMock() {
  return {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    verbose: jest.fn(),
    fatal: jest.fn(),
  };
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
      to: '2026-01-01',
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

function harness() {
  const prisma = {
    project: {
      findFirst: jest.fn(async () => ({
        id: PROJECT_ID,
        name: 'Website redesign',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      })),
      findUnique: jest.fn(async () => ({ name: 'Website redesign' })),
    },
    task: { findMany: jest.fn(async (): Promise<unknown[]> => []) },
    auditLog: { findMany: jest.fn(async (): Promise<unknown[]> => []) },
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
  (prisma as { $transaction: unknown }).$transaction = jest.fn(async (input: unknown) => {
    if (Array.isArray(input)) return Promise.all(input);
    return (input as (tx: Record<string, unknown>) => Promise<unknown>)(prisma);
  });

  const access = { assertMember: jest.fn(async () => undefined) };
  const queues = { add: jest.fn(async () => ({ id: EXPORT_ID })) };
  const storage = {
    put: jest.fn(async () => undefined),
    read: jest.fn(async () => Buffer.from('id,title\r\n', 'utf8')),
    delete: jest.fn(async () => undefined),
  };
  const notifications = { create: jest.fn(async () => null) };
  const logger = loggerMock();
  const service = new ReportsService(
    prisma as never,
    access as never,
    queues as never,
    storage as never,
    notifications as never,
    logger as never,
  );
  return { service, prisma, access, queues, storage, notifications, logger };
}

describe('Phase 5 report service branch coverage', () => {
  it('serializes unknown statuses, missing downloads and both export formats safely', async () => {
    const h = harness();
    h.prisma.reportExport.findFirst.mockResolvedValueOnce(
      reportRecord({
        status: 'unknown',
        format: 'docx',
        fileKey: null,
        completedAt: new Date('2026-01-10T01:00:00.000Z'),
      }),
    );
    await expect(h.service.getExport(EXPORT_ID, USER_ID)).resolves.toMatchObject({
      status: 'failed',
      format: 'csv',
      downloadUrl: null,
      errorMessage: null,
    });

    h.prisma.reportExport.findFirst.mockResolvedValueOnce(null);
    await expect(
      h.service.downloadExport(EXPORT_ID, USER_ID, {
        setHeader: jest.fn(),
        send: jest.fn(),
      } as never),
    ).rejects.toThrow(NotFoundException);

    h.prisma.reportExport.findFirst.mockResolvedValueOnce(
      reportRecord({
        status: JobStatus.completed,
        format: 'docx',
        fileKey: 'reports/export-1.docx',
      }),
    );
    const csvResponse = { setHeader: jest.fn(), send: jest.fn() };
    await h.service.downloadExport(EXPORT_ID, USER_ID, csvResponse as never);
    expect(csvResponse.setHeader).toHaveBeenCalledWith('Content-Type', 'text/csv; charset=utf-8');

    h.prisma.reportExport.findFirst.mockResolvedValueOnce(
      reportRecord({
        status: JobStatus.completed,
        format: 'pdf',
        fileKey: 'reports/export-1.pdf',
      }),
    );
    const pdfResponse = { setHeader: jest.fn(), send: jest.fn() };
    await h.service.downloadExport(EXPORT_ID, USER_ID, pdfResponse as never);
    expect(pdfResponse.setHeader).toHaveBeenCalledWith('Content-Type', 'application/pdf');
  });

  it('rejects inverted and excessive ranges and marks queue failures', async () => {
    const h = harness();
    await expect(
      h.service.createExport(PROJECT_ID, USER_ID, {
        format: 'csv',
        from: '2026-02-01',
        to: '2026-01-01',
      } as never),
    ).rejects.toThrow(BadRequestException);

    await expect(
      h.service.createExport(PROJECT_ID, USER_ID, {
        format: 'csv',
        from: '2000-01-01',
        to: '2026-01-01',
      } as never),
    ).rejects.toThrow(/supported range/);

    h.queues.add.mockRejectedValueOnce(new Error('queue unavailable'));
    await expect(
      h.service.createExport(PROJECT_ID, USER_ID, {
        format: 'csv',
        from: '2026-01-01',
        to: '2026-01-01',
      } as never),
    ).rejects.toThrow('queue unavailable');
    expect(h.prisma.reportExport.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: JobStatus.failed }) }),
    );
  });

  it('handles missing, completed, unauthorized, missing-project and PDF generation paths', async () => {
    const h = harness();

    h.prisma.reportExport.findUnique.mockResolvedValueOnce(null);
    await expect(h.service.generate(EXPORT_ID)).rejects.toThrow(NotFoundException);

    h.prisma.reportExport.findUnique.mockResolvedValueOnce(
      reportRecord({ status: JobStatus.completed, rowCount: null, format: 'docx' }),
    );
    await expect(h.service.generate(EXPORT_ID)).resolves.toEqual({
      rowCount: 0,
      format: 'csv',
    });

    h.prisma.projectMember.findUnique.mockResolvedValueOnce(null as never);
    await expect(h.service.generate(EXPORT_ID)).rejects.toThrow(ForbiddenException);
    expect(h.prisma.reportExport.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: JobStatus.failed,
          errorMessage: expect.stringContaining('no longer has access'),
        }),
      }),
    );

    h.prisma.project.findUnique.mockResolvedValueOnce(null as never);
    await expect(h.service.generate(EXPORT_ID)).rejects.toThrow(NotFoundException);

    h.prisma.task.findMany.mockResolvedValueOnce([
      {
        id: 'task-1',
        title: 'Ship report',
        description: null,
        status: TaskStatus.done,
        priority: 'high',
        dueDate: new Date('2026-01-01T00:00:00.000Z'),
        completedAt: new Date('2026-01-01T00:00:00.000Z'),
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        assignee: {
          firstName: 'Ada',
          lastName: 'Lovelace',
          email: 'ada@example.test',
        },
      },
    ]);
    h.prisma.reportExport.findUnique.mockResolvedValueOnce(
      reportRecord({
        format: 'pdf',
        filters: {
          from: '2026-01-01',
          to: '2026-01-01',
          status: 'all',
          priority: 'all',
          assigneeId: 'user-1',
        },
      }),
    );
    await expect(h.service.generate(EXPORT_ID)).resolves.toEqual({ rowCount: 1, format: 'pdf' });
    expect(h.storage.put).toHaveBeenCalledWith(`reports/${EXPORT_ID}.pdf`, expect.any(Buffer));
  });

  it('keeps completed artifacts when ready notifications fail with Error and non-Error values', async () => {
    const h = harness();
    h.notifications.create.mockRejectedValueOnce(new Error('smtp unavailable'));
    await expect(h.service.generate(EXPORT_ID)).resolves.toMatchObject({ format: 'csv' });
    expect(h.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('smtp unavailable'),
      ReportsService.name,
    );

    h.notifications.create.mockRejectedValueOnce('offline');
    await expect(h.service.generate(EXPORT_ID)).resolves.toMatchObject({ format: 'csv' });
    expect(h.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('unknown error'),
      ReportsService.name,
    );
  });

  it('continues expired-artifact cleanup when storage deletion fails', async () => {
    const h = harness();
    h.prisma.reportExport.findMany.mockResolvedValueOnce([
      { id: 'expired-1', fileKey: 'reports/expired-1.csv' },
      { id: 'expired-2', fileKey: 'reports/expired-2.csv' },
      { id: 'expired-3', fileKey: null },
    ]);
    h.storage.delete
      .mockRejectedValueOnce(new Error('disk unavailable'))
      .mockRejectedValueOnce('offline');

    await expect(h.service.cleanupExpired()).resolves.toBe(3);
    expect(h.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('disk unavailable'),
      ReportsService.name,
    );
    expect(h.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('unknown error'),
      ReportsService.name,
    );
    expect(h.prisma.reportExport.update).toHaveBeenCalledTimes(3);
  });

  it('validates summary inputs and exercises fallback workload calculations', async () => {
    const h = harness();

    h.prisma.project.findFirst.mockResolvedValueOnce(null as never);
    await expect(
      h.service.summary(PROJECT_ID, USER_ID, { from: '2026-01-01', to: '2026-01-01' } as never),
    ).rejects.toThrow(NotFoundException);

    await expect(
      h.service.summary(PROJECT_ID, USER_ID, { from: '2026-02-01', to: '2026-01-01' } as never),
    ).rejects.toThrow(BadRequestException);

    await expect(
      h.service.summary(PROJECT_ID, USER_ID, { from: '2000-01-01', to: '2026-01-01' } as never),
    ).rejects.toThrow(/supported range/);

    await expect(
      h.service.summary(PROJECT_ID, USER_ID, { from: '2026-01-01', to: '2026-01-01' } as never),
    ).resolves.toMatchObject({ totals: { completionRate: 0 } });

    h.prisma.auditLog.findMany.mockResolvedValueOnce([
      { newData: [], oldData: [], createdAt: new Date('2026-01-01T00:00:00.000Z') },
      {
        newData: { status: 1 },
        oldData: { status: 1 },
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);
    h.prisma.task.findMany.mockResolvedValueOnce([
      {
        id: 'task-open',
        title: 'Open task',
        status: TaskStatus.in_progress,
        priority: 'medium',
        assigneeId: null,
        dueDate: new Date('2025-12-31T00:00:00.000Z'),
        completedAt: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        assignee: null,
      },
      {
        id: 'task-baseline',
        title: 'Baseline task',
        status: TaskStatus.in_progress,
        priority: 'medium',
        assigneeId: 'user-1',
        dueDate: new Date('2026-01-01T00:00:00.000Z'),
        completedAt: null,
        createdAt: new Date('2025-12-31T00:00:00.000Z'),
        assignee: null,
      },
      {
        id: 'task-done',
        title: 'Done task',
        status: TaskStatus.done,
        priority: 'medium',
        assigneeId: 'user-1',
        dueDate: null,
        completedAt: new Date('2026-01-01T00:00:00.000Z'),
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        assignee: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.test' },
      },
      {
        id: 'task-overdue-named',
        title: 'Overdue task',
        status: TaskStatus.todo,
        priority: 'medium',
        assigneeId: 'user-2',
        dueDate: new Date('2026-01-01T00:00:00.000Z'),
        completedAt: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        assignee: { firstName: '', lastName: '', email: 'fallback@example.test' },
      },
    ]);
    h.prisma.projectMember.findMany.mockResolvedValueOnce([
      {
        userId: 'user-1',
        user: { firstName: 'Project', lastName: 'Member', email: 'member@example.test' },
      },
      {
        userId: 'user-2',
        user: { firstName: '', lastName: '', email: 'fallback@example.test' },
      },
    ]);
    const summary = await h.service.summary(PROJECT_ID, USER_ID, {
      from: '2026-01-01',
      to: '2026-01-01',
    } as never);
    expect(summary.history.statusTransitionsAvailable).toBe(false);
    expect(summary.workload).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'Unassigned' })]),
    );
    expect(summary.overdueTasks).toEqual(
      expect.arrayContaining([expect.objectContaining({ assigneeName: 'fallback@example.test' })]),
    );
  });
});
