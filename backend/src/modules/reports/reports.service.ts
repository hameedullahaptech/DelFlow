import {
  BadRequestException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { JobStatus, NotificationType, Prisma, TaskPriority, TaskStatus } from '@prisma/client';
import type { Response } from 'express';
import { JsonLoggerService } from '../../common/utils/json-logger.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import { QueueRegistryService } from '../../queues/queue-registry.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { NotificationService } from '../notification/notification.service';
import { StorageService } from '../attachments/storage.service';
import {
  type CreateReportExportDto,
  type ReportExportResponseDto,
  type ReportFormat,
  type ReportJobStatus,
  type ReportSummaryDto,
  type ReportSummaryQueryDto,
  REPORT_FORMATS,
} from './dto/reports.dto';
import { toCsv, toPdf, type ReportRow } from './report-generator';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_DAYS = 366;
const MAX_EXPORT_RANGE_DAYS = 3660;
const EXPORT_TTL_MS = 24 * 60 * 60 * 1000;
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

interface NormalizedFilters {
  from: string;
  to: string;
  status: 'all' | TaskStatus;
  priority: 'all' | TaskPriority;
  assigneeId: string | null;
}

function dateKey(value: Date | string): string {
  return new Date(value).toISOString().slice(0, 10);
}

function dateKeys(from: string, to: string): string[] {
  const keys: string[] = [];
  for (
    let time = Date.parse(`${from}T00:00:00.000Z`);
    time <= Date.parse(`${to}T00:00:00.000Z`);
    time += DAY_MS
  ) {
    keys.push(new Date(time).toISOString().slice(0, 10));
  }
  return keys;
}

function jsonString(value: Prisma.JsonValue | null, key: string): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const nested = (value as Record<string, unknown>)[key];
  return typeof nested === 'string' ? nested : null;
}

function isReportFormat(value: unknown): value is ReportFormat {
  return typeof value === 'string' && (REPORT_FORMATS as readonly string[]).includes(value);
}

function statusValue(value: unknown): ReportJobStatus {
  const allowed: readonly ReportJobStatus[] = [
    'waiting',
    'active',
    'completed',
    'failed',
    'delayed',
  ];
  return allowed.includes(value as ReportJobStatus) ? (value as ReportJobStatus) : 'failed';
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly queues: QueueRegistryService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationService,
    private readonly logger: JsonLoggerService,
  ) {}

  async summary(
    projectId: string,
    userId: string,
    query: ReportSummaryQueryDto,
  ): Promise<ReportSummaryDto> {
    await this.access.assertMember(projectId, userId);
    return this.summaryInternal(projectId, {
      from: query.from,
      to: query.to,
      status: 'all',
      priority: 'all',
      assigneeId: null,
    });
  }

  async createExport(
    projectId: string,
    userId: string,
    input: CreateReportExportDto,
  ): Promise<ReportExportResponseDto> {
    await this.access.assertMember(projectId, userId);
    await this.cleanupExpired();

    const filters = this.normalizeFilters(input);
    const fingerprint = createHash('sha256')
      .update(JSON.stringify({ format: input.format, filters }))
      .digest('hex');
    // The minute bucket keeps a completed export from permanently blocking a
    // later identical request while still collapsing in-flight duplicates.
    const minuteBucket = Math.floor(Date.now() / 60_000);
    const idempotencyKey = `${projectId}:${minuteBucket}:${fingerprint}`.slice(0, 128);

    const existing = await this.prisma.reportExport.findFirst({
      where: {
        userId,
        idempotencyKey,
        status: { in: [JobStatus.waiting, JobStatus.active, JobStatus.delayed] },
        requestedAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
      },
      orderBy: { requestedAt: 'desc' },
    });
    if (existing) return this.toResponse(existing);

    const record = await this.prisma.reportExport.create({
      data: {
        userId,
        projectId,
        format: input.format,
        status: JobStatus.waiting,
        filters: filters as unknown as Prisma.InputJsonValue,
        idempotencyKey,
        expiresAt: new Date(Date.now() + EXPORT_TTL_MS),
      },
    });

    try {
      await this.queues.add(
        QUEUE_NAMES.REPORTS,
        'generate-export',
        {
          reportExportId: record.id,
          projectId,
          userId,
          requestId: record.id,
        },
        { jobId: record.id },
      );
    } catch (error: unknown) {
      await this.markFailed(record.id, 'Export could not be queued');
      throw error;
    }
    return this.toResponse(record);
  }

  async getExport(jobId: string, userId: string): Promise<ReportExportResponseDto> {
    await this.cleanupExpired();
    const record = await this.prisma.reportExport.findFirst({ where: { id: jobId, userId } });
    if (!record) throw new NotFoundException('Report export not found');
    return this.toResponse(record);
  }

  async downloadExport(jobId: string, userId: string, response: Response): Promise<void> {
    await this.cleanupExpired();
    const record = await this.prisma.reportExport.findFirst({ where: { id: jobId, userId } });
    if (!record) throw new NotFoundException('Report export not found');
    if (record.status !== JobStatus.completed || !record.fileKey) {
      throw new GoneException('Report export is not available');
    }
    const data = await this.storage.read(record.fileKey);
    const format = isReportFormat(record.format) ? record.format : 'csv';
    const fileName = `delflow-report-${record.projectId.slice(0, 8)}.${format}`;
    response.setHeader(
      'Content-Type',
      format === 'pdf' ? 'application/pdf' : 'text/csv; charset=utf-8',
    );
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${fileName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    );
    response.setHeader('Cache-Control', 'no-store');
    response.send(data);
  }

  async markActive(id: string): Promise<void> {
    await this.prisma.reportExport.update({
      where: { id },
      data: { status: JobStatus.active, errorMessage: null },
    });
  }

  async markCompleted(id: string, fileKey: string, rowCount: number): Promise<void> {
    await this.prisma.reportExport.update({
      where: { id },
      data: {
        status: JobStatus.completed,
        fileKey,
        rowCount,
        completedAt: new Date(),
        errorMessage: null,
      },
    });
  }

  async markFailed(id: string, message: string): Promise<void> {
    await this.prisma.reportExport.update({
      where: { id },
      data: {
        status: JobStatus.failed,
        errorMessage: message.slice(0, 2000),
        completedAt: new Date(),
      },
    });
  }

  /** Worker entrypoint. Re-reads authoritative data and is idempotent after partial completion. */
  async generate(id: string): Promise<{ rowCount: number; format: ReportFormat }> {
    const record = await this.prisma.reportExport.findUnique({ where: { id } });
    if (!record) throw new NotFoundException('Report export not found');
    if (record.status === JobStatus.completed) {
      return { rowCount: record.rowCount ?? 0, format: this.formatOf(record.format) };
    }

    await this.markActive(id);
    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: record.projectId, userId: record.userId } },
      include: { user: { select: { isActive: true, deletedAt: true } } },
    });
    if (!membership?.user.isActive || membership.user.deletedAt) {
      await this.markFailed(id, 'The requesting user no longer has access to this project');
      throw new ForbiddenException('Report export requester is no longer authorized');
    }

    const filters = this.filtersOf(record.filters);
    let rows: ReportRow[];
    let projectName: string;
    try {
      ({ rows, projectName } = await this.exportRows(record.projectId, filters));
    } catch (error: unknown) {
      await this.markFailed(id, 'Report data query failed');
      throw error;
    }
    const format = this.formatOf(record.format);
    const fileKey = `reports/${record.id}.${format}`;

    if (!record.fileKey) {
      try {
        const bytes =
          format === 'pdf' ? toPdf(`DelFlow report: ${projectName}`, rows) : toCsv(rows);
        await this.storage.put(fileKey, bytes);
        await this.prisma.reportExport.update({
          where: { id },
          data: { fileKey, rowCount: rows.length },
        });
      } catch (error: unknown) {
        await this.markFailed(id, 'Report storage upload failed');
        throw error;
      }
    }

    try {
      await this.notifyReady(record.userId, record.projectId, record.id, format, projectName);
    } catch (error: unknown) {
      // The artifact is ready even if notification delivery is unavailable.
      this.logger.warn(
        `Report ready notification failed for ${id}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
        ReportsService.name,
      );
    }
    await this.markCompleted(id, fileKey, rows.length);
    return { rowCount: rows.length, format };
  }

  async cleanupExpired(): Promise<number> {
    const expired = await this.prisma.reportExport.findMany({
      where: { expiresAt: { lt: new Date() }, status: JobStatus.completed, fileKey: { not: null } },
      take: 100,
      select: { id: true, fileKey: true },
    });
    for (const item of expired) {
      if (item.fileKey) {
        try {
          await this.storage.delete(item.fileKey);
        } catch (error: unknown) {
          this.logger.warn(
            `Expired report cleanup failed for ${item.id}: ${
              error instanceof Error ? error.message : 'unknown error'
            }`,
            ReportsService.name,
          );
        }
      }
      await this.prisma.reportExport.update({
        where: { id: item.id },
        data: { fileKey: null, errorMessage: 'Export expired and was removed', completedAt: null },
      });
    }
    return expired.length;
  }

  private normalizeFilters(input: CreateReportExportDto): NormalizedFilters {
    const today = new Date().toISOString().slice(0, 10);
    const to = input.to ?? today;
    const from =
      input.from ??
      new Date(Date.parse(`${to}T00:00:00.000Z`) - 364 * DAY_MS).toISOString().slice(0, 10);
    if (from > to) throw new BadRequestException('from must not be after to');
    if (dateKeys(from, to).length > MAX_EXPORT_RANGE_DAYS) {
      throw new BadRequestException('Report period exceeds the supported range');
    }
    return {
      from,
      to,
      status: input.status ?? 'all',
      priority: input.priority ?? 'all',
      assigneeId: input.assigneeId ?? null,
    };
  }

  private filtersOf(value: Prisma.JsonValue): NormalizedFilters {
    const record =
      value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    const today = new Date().toISOString().slice(0, 10);
    return {
      from: typeof record.from === 'string' ? record.from : today,
      to: typeof record.to === 'string' ? record.to : today,
      status: this.inEnum(record.status, Object.values(TaskStatus), 'all') as 'all' | TaskStatus,
      priority: this.inEnum(record.priority, Object.values(TaskPriority), 'all') as
        | 'all'
        | TaskPriority,
      assigneeId: typeof record.assigneeId === 'string' ? record.assigneeId : null,
    };
  }

  private inEnum(value: unknown, values: readonly string[], fallback: string): string {
    return typeof value === 'string' && values.includes(value) ? value : fallback;
  }

  private formatOf(value: string): ReportFormat {
    return isReportFormat(value) ? value : 'csv';
  }

  private toResponse(record: {
    id: string;
    projectId: string;
    format: string;
    status: JobStatus;
    requestedAt: Date;
    completedAt: Date | null;
    rowCount: number | null;
    errorMessage: string | null;
    fileKey: string | null;
  }): ReportExportResponseDto {
    return {
      jobId: record.id,
      status: statusValue(record.status),
      format: this.formatOf(record.format),
      projectId: record.projectId,
      requestedAt: record.requestedAt.toISOString(),
      completedAt: record.completedAt?.toISOString() ?? null,
      rowCount: record.rowCount,
      downloadUrl:
        record.status === JobStatus.completed && record.fileKey
          ? `/api/reports/exports/${record.id}/download`
          : null,
      errorMessage: record.errorMessage?.slice(0, 500) ?? null,
    };
  }

  private async summaryInternal(
    projectId: string,
    filters: Omit<NormalizedFilters, 'from' | 'to'> & { from?: string; to?: string },
  ): Promise<ReportSummaryDto> {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, deletedAt: null },
      select: { id: true, createdAt: true, name: true },
    });
    if (!project) throw new NotFoundException('Project not found');

    const today = new Date().toISOString().slice(0, 10);
    const defaultFrom = dateKey(project.createdAt) > today ? today : dateKey(project.createdAt);
    const fallbackFrom = new Date(Date.parse(`${today}T00:00:00.000Z`) - 89 * DAY_MS)
      .toISOString()
      .slice(0, 10);
    const from = filters.from ?? (defaultFrom < fallbackFrom ? fallbackFrom : defaultFrom);
    const to = filters.to ?? today;
    if (from > to) throw new BadRequestException('from must not be after to');
    const keys = dateKeys(from, to);
    if (keys.length === 0 || keys.length > MAX_RANGE_DAYS) {
      throw new BadRequestException('Report period exceeds the supported range');
    }
    const toExclusive = new Date(Date.parse(`${to}T00:00:00.000Z`) + DAY_MS);

    const [tasks, auditLogs, members] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where: { projectId, deletedAt: null, createdAt: { lt: toExclusive } },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          assigneeId: true,
          dueDate: true,
          completedAt: true,
          createdAt: true,
          assignee: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
        orderBy: { createdAt: 'asc' },
        take: 10000,
      }),
      this.prisma.auditLog.findMany({
        where: {
          projectId,
          module: 'task',
          action: { in: ['task.updated', 'task.status_changed'] },
          createdAt: { gte: new Date(`${from}T00:00:00.000Z`), lt: toExclusive },
        },
        orderBy: { createdAt: 'asc' },
        take: 20000,
      }),
      this.prisma.projectMember.findMany({
        where: { projectId, user: { deletedAt: null } },
        select: {
          userId: true,
          user: { select: { firstName: true, lastName: true, email: true } },
        },
        orderBy: { userId: 'asc' },
        take: 1000,
      }),
    ]);

    const statusTransitions = auditLogs.filter(
      (log) =>
        jsonString(log.newData, 'status') === TaskStatus.done &&
        jsonString(log.oldData, 'status') !== TaskStatus.done,
    );
    const historyAvailable = statusTransitions.length > 0;

    const createdCounts = new Map<string, number>();
    const completedCounts = new Map<string, number>();
    for (const task of tasks) {
      const created = dateKey(task.createdAt);
      if (keys.includes(created)) createdCounts.set(created, (createdCounts.get(created) ?? 0) + 1);
    }
    if (historyAvailable) {
      for (const log of statusTransitions) {
        const key = dateKey(log.createdAt);
        if (keys.includes(key)) completedCounts.set(key, (completedCounts.get(key) ?? 0) + 1);
      }
    } else {
      for (const task of tasks) {
        if (!task.completedAt) continue;
        const key = dateKey(task.completedAt);
        if (keys.includes(key)) completedCounts.set(key, (completedCounts.get(key) ?? 0) + 1);
      }
    }

    const baselineOpen = tasks.filter((task) => {
      if (dateKey(task.createdAt) >= from) return false;
      return !task.completedAt || dateKey(task.completedAt) >= from;
    }).length;
    const totalCreated = [...createdCounts.values()].reduce((sum, count) => sum + count, 0);
    let createdCumulative = 0;
    let completedCumulative = 0;
    const completionOverTime = keys.map((key) => {
      createdCumulative += createdCounts.get(key) ?? 0;
      completedCumulative += completedCounts.get(key) ?? 0;
      const remaining = Math.max(0, baselineOpen + createdCumulative - completedCumulative);
      return { date: key, completed: completedCumulative, created: createdCumulative, remaining };
    });
    const burndown = completionOverTime.map((point, index) => ({
      date: point.date,
      remaining: point.remaining,
      ideal: Math.max(
        0,
        Math.round((baselineOpen + totalCreated) * (1 - index / Math.max(1, keys.length - 1))),
      ),
    }));

    const memberNames = new Map(
      members.map((member) => [
        member.userId,
        `${member.user.firstName} ${member.user.lastName}`.trim() || member.user.email,
      ]),
    );
    const workloadMap = new Map<string, { open: number; inProgress: number; overdue: number }>();
    for (const task of tasks) {
      if (task.status === TaskStatus.done) continue;
      const key = task.assigneeId ?? 'unassigned';
      const entry = workloadMap.get(key) ?? { open: 0, inProgress: 0, overdue: 0 };
      entry.open += 1;
      if (task.status === TaskStatus.in_progress || task.status === TaskStatus.in_review) {
        entry.inProgress += 1;
      }
      if (task.dueDate && dateKey(task.dueDate) < today) entry.overdue += 1;
      workloadMap.set(key, entry);
    }
    const workload = [
      ...members.map((member) => ({
        userId: member.userId,
        name: memberNames.get(member.userId) ?? 'Unknown member',
        ...(workloadMap.get(member.userId) ?? { open: 0, inProgress: 0, overdue: 0 }),
      })),
      ...(workloadMap.has('unassigned')
        ? [
            {
              userId: null,
              name: 'Unassigned',
              ...workloadMap.get('unassigned')!,
            },
          ]
        : []),
    ].map((entry) => ({ ...entry, total: entry.open }));

    const overdueTasks = tasks
      .filter(
        (task) => task.status !== TaskStatus.done && task.dueDate && dateKey(task.dueDate) < today,
      )
      .map((task) => ({
        id: task.id,
        title: task.title,
        dueDate: task.dueDate ? dateKey(task.dueDate) : null,
        status: task.status,
        priority: task.priority,
        assigneeId: task.assigneeId,
        assigneeName: task.assignee
          ? `${task.assignee.firstName} ${task.assignee.lastName}`.trim() || task.assignee.email
          : null,
      }))
      .slice(0, 1000);

    const completed = tasks.filter((task) => task.status === TaskStatus.done).length;
    return {
      projectId,
      period: { from, to },
      totals: {
        tasks: tasks.length,
        completed,
        open: tasks.length - completed,
        overdue: overdueTasks.length,
        completionRate: tasks.length ? Math.round((completed / tasks.length) * 10000) / 100 : 0,
      },
      completionOverTime,
      burndown,
      workload,
      overdueTasks,
      history: {
        statusTransitionsAvailable: historyAvailable,
        note: historyAvailable
          ? 'Completion series is derived from durable task status-change audit events.'
          : 'No status-transition audit history is available for the period; completion uses current task completion timestamps.',
      },
    };
  }

  private async exportRows(
    projectId: string,
    filters: NormalizedFilters,
  ): Promise<{ rows: ReportRow[]; projectName: string }> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { name: true },
    });
    if (!project) throw new NotFoundException('Project not found');
    const toExclusive = new Date(Date.parse(`${filters.to}T00:00:00.000Z`) + DAY_MS);
    const tasks = await this.prisma.task.findMany({
      where: {
        projectId,
        deletedAt: null,
        createdAt: { lt: toExclusive },
        ...(filters.status !== 'all' ? { status: filters.status } : {}),
        ...(filters.priority !== 'all' ? { priority: filters.priority } : {}),
        ...(filters.assigneeId ? { assigneeId: filters.assigneeId } : {}),
      },
      select: {
        id: true,
        title: true,
        description: true,
        status: true,
        priority: true,
        dueDate: true,
        completedAt: true,
        createdAt: true,
        assignee: { select: { firstName: true, lastName: true, email: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 10000,
    });
    return {
      projectName: project.name,
      rows: tasks.map((task) => ({
        id: task.id,
        title: task.title,
        description: task.description ?? '',
        status: task.status,
        priority: task.priority,
        dueDate: task.dueDate ? dateKey(task.dueDate) : '',
        assignee: task.assignee
          ? `${task.assignee.firstName} ${task.assignee.lastName}`.trim() || task.assignee.email
          : '',
        createdAt: task.createdAt.toISOString(),
        completedAt: task.completedAt?.toISOString() ?? '',
      })),
    };
  }

  private async notifyReady(
    userId: string,
    projectId: string,
    exportId: string,
    format: ReportFormat,
    projectName: string,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, firstName: true, lastName: true, isActive: true, deletedAt: true },
    });
    if (!user || !user.isActive || user.deletedAt) return;
    await this.notifications.create({
      userId,
      type: NotificationType.report_ready,
      email: user.email,
      userName: `${user.firstName} ${user.lastName}`.trim(),
      payload: {
        title: 'Report export ready',
        message: `The ${format.toUpperCase()} export for ${projectName} is ready to download.`,
        actionUrl: `/projects/${projectId}/reports`,
        projectId,
        reportExportId: exportId,
        reportFormat: format,
      },
    });
  }
}
