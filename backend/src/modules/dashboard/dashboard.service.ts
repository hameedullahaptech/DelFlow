import { Injectable } from '@nestjs/common';
import { TaskStatus } from '@prisma/client';
import { JsonLoggerService } from '../../common/utils/json-logger.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService, type ActivityItem } from '../activity/activity.service';
import { NotificationService } from '../notification/notification.service';
import type { DashboardSummaryDto } from './dto/dashboard.dto';
import {
  isValidTimezone,
  localDateKey,
  startOfLocalWeek,
  startOfTrend,
  trendDateKeys,
} from './timezone.util';

const CACHE_TTL_SECONDS = 60;
const STATUS_LABELS: Record<TaskStatus, string> = {
  [TaskStatus.todo]: 'To do',
  [TaskStatus.in_progress]: 'In progress',
  [TaskStatus.in_review]: 'In review',
  [TaskStatus.done]: 'Done',
};

function cacheKey(userId: string): string {
  return `dashboard:summary:${userId}`;
}

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationService,
    private readonly logger: JsonLoggerService,
  ) {}

  async summary(userId: string): Promise<DashboardSummaryDto> {
    try {
      const cached = await this.cache.get<DashboardSummaryDto>(cacheKey(userId));
      if (cached) return cached;
    } catch (error: unknown) {
      this.logger.warn(
        `Dashboard cache read failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        DashboardService.name,
      );
    }

    const result = await this.aggregate(userId);
    try {
      await this.cache.set(cacheKey(userId), result, CACHE_TTL_SECONDS);
    } catch (error: unknown) {
      this.logger.warn(
        `Dashboard cache write failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        DashboardService.name,
      );
    }
    return result;
  }

  async invalidate(userId: string): Promise<void> {
    try {
      await this.cache.delete(cacheKey(userId));
    } catch (error: unknown) {
      this.logger.warn(
        `Dashboard cache invalidation failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        DashboardService.name,
      );
    }
  }

  async invalidateProject(projectId: string, extraUserIds: string[] = []): Promise<void> {
    const members = await this.prisma.projectMember.findMany({
      where: { projectId },
      select: { userId: true },
    });
    const userIds = new Set([...members.map((member) => member.userId), ...extraUserIds]);
    await Promise.all([...userIds].map((userId) => this.invalidate(userId)));
  }

  private async aggregate(userId: string): Promise<DashboardSummaryDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { timezone: true },
    });
    const timezone = user?.timezone && isValidTimezone(user.timezone) ? user.timezone : 'UTC';
    const now = new Date();
    const memberships = await this.prisma.projectMember.findMany({
      where: { userId, project: { deletedAt: null } },
      select: { projectId: true, role: true },
    });
    const projectIds = memberships.map((membership) => membership.projectId);
    const roleByProject = new Map(
      memberships.map((membership) => [membership.projectId, membership.role]),
    );
    const taskWhere = {
      projectId: { in: projectIds },
      deletedAt: null,
    } as const;
    const localDate = localDateKey(now, timezone);
    const dueBefore = new Date(`${localDate}T00:00:00.000Z`);
    const weekStart = startOfLocalWeek(now, timezone);
    const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);
    const trendStart = startOfTrend(now, timezone);
    const keys = trendDateKeys(now, timezone);
    const keySet = new Set(keys);

    const [
      openTasks,
      overdueTasks,
      completedThisWeek,
      unreadNotifications,
      statusGroups,
      trendTasks,
    ] = await this.prisma.$transaction([
      this.prisma.task.count({ where: { ...taskWhere, status: { not: TaskStatus.done } } }),
      this.prisma.task.count({
        where: { ...taskWhere, status: { not: TaskStatus.done }, dueDate: { lt: dueBefore } },
      }),
      this.prisma.task.count({
        where: {
          ...taskWhere,
          status: TaskStatus.done,
          completedAt: { gte: weekStart, lt: weekEnd },
        },
      }),
      this.prisma.notification.count({ where: { userId, isRead: false } }),
      this.prisma.task.groupBy({
        by: ['status'],
        where: taskWhere,
        orderBy: { status: 'asc' },
        _count: { _all: true },
      }),
      this.prisma.task.findMany({
        where: { ...taskWhere, createdAt: { gte: trendStart } },
        select: { createdAt: true, completedAt: true },
      }),
    ]);

    const statusMap = new Map(
      statusGroups.map((group) => [
        group.status,
        Number((group._count as { _all?: number } | undefined)?._all ?? 0),
      ]),
    );
    const statusDistribution = (Object.keys(STATUS_LABELS) as TaskStatus[]).map((status) => ({
      label: STATUS_LABELS[status],
      value: statusMap.get(status) ?? 0,
    }));

    const createdByKey = new Map<string, number>();
    const completedByKey = new Map<string, number>();
    for (const task of trendTasks) {
      const createdKey = localDateKey(task.createdAt, timezone);
      if (keySet.has(createdKey)) {
        createdByKey.set(createdKey, (createdByKey.get(createdKey) ?? 0) + 1);
      }
      if (task.completedAt) {
        const completedKey = localDateKey(task.completedAt, timezone);
        if (keySet.has(completedKey)) {
          completedByKey.set(completedKey, (completedByKey.get(completedKey) ?? 0) + 1);
        }
      }
    }
    const completionTrend = keys.map((date) => ({
      date,
      completed: completedByKey.get(date) ?? 0,
      created: createdByKey.get(date) ?? 0,
    }));

    const [recentProjects, recentTasks] = await this.prisma.$transaction([
      this.prisma.project.findMany({
        where: { id: { in: projectIds }, deletedAt: null },
        orderBy: { updatedAt: 'desc' },
        take: 5,
        select: { id: true, name: true, status: true, updatedAt: true },
      }),
      this.prisma.task.findMany({
        where: taskWhere,
        orderBy: { updatedAt: 'desc' },
        take: 5,
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          updatedAt: true,
          projectId: true,
          project: { select: { name: true } },
        },
      }),
    ]);

    const [recentActivity, notificationPage] = await Promise.all([
      this.activity.recent(userId, 10),
      this.notifications.list(userId, { page: 1, pageSize: 5, unreadOnly: false }),
    ]);

    return {
      stats: {
        totalProjects: projectIds.length,
        openTasks,
        completedThisWeek,
        overdueTasks,
        unreadNotifications,
      },
      charts: { statusDistribution, completionTrend },
      recentProjects: recentProjects.map((project) => ({
        id: project.id,
        name: project.name,
        status: project.status,
        updatedAt: project.updatedAt.toISOString(),
        viewerRole: roleByProject.get(project.id) ?? 'viewer',
      })),
      recentTasks: recentTasks.map((task) => ({
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        projectId: task.projectId,
        projectName: task.project.name,
        dueDate: task.dueDate ? task.dueDate.toISOString().slice(0, 10) : null,
        updatedAt: task.updatedAt.toISOString(),
      })),
      recentActivity: recentActivity.map((item) => this.activityItem(item)),
      recentNotifications: notificationPage.items.map((item) => ({
        ...item,
        createdAt: item.createdAt.toISOString(),
      })),
    };
  }

  private activityItem(item: ActivityItem) {
    return { ...item, createdAt: item.createdAt.toISOString() };
  }
}
