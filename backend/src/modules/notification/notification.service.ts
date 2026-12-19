import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType, Prisma, TaskStatus } from '@prisma/client';
import { AppConfigService } from '../../config/app-config.service';
import { CorrelationContextService } from '../../common/services/correlation-context.service';
import { JsonLoggerService } from '../../common/utils/json-logger.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import {
  createDomainEvent,
  DOMAIN_EVENTS,
  type DueSoonDomainEventPayload,
  type NotificationDomainEventPayload,
} from '../../events/domain-events';
import { EventBusService } from '../../events/event-bus.service';
import { EmailNotificationChannel } from './channels/email-notification.channel';
import { InAppNotificationChannel } from './channels/in-app-notification.channel';
import type { ListNotificationsDto } from './dto/notification.dto';
import { parseNotificationPayload, type NotificationPayload } from './notification-payload';

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  payload: unknown;
  email?: string;
  userName?: string;
  dedupe?: { field: 'taskId' | 'commentId' | 'projectId'; value: string };
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: NotificationType;
  payload: NotificationPayload;
  isRead: boolean;
  createdAt: Date;
}

const DEDUPE_WINDOW_MS = 5 * 60 * 1000;

@Injectable()
export class NotificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly inApp: InAppNotificationChannel,
    private readonly email: EmailNotificationChannel,
    private readonly events: EventBusService,
    private readonly correlation: CorrelationContextService,
    private readonly logger: JsonLoggerService,
  ) {}

  async list(
    userId: string,
    query: ListNotificationsDto,
  ): Promise<{
    items: NotificationItem[];
    meta: { total: number; page: number; pageSize: number };
  }> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(query.type ? { type: query.type } : {}),
      ...(query.unreadOnly ? { isRead: false } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.notification.count({ where }),
    ]);
    return {
      items: items.map((item) =>
        this.toItem(item.id, item.userId, item.type, item.payload, item.isRead, item.createdAt),
      ),
      meta: { total, page, pageSize },
    };
  }

  async unreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { userId, isRead: false } });
  }

  async markRead(userId: string, id: string): Promise<NotificationItem> {
    const existing = await this.prisma.notification.findFirst({ where: { id, userId } });
    if (!existing) throw new NotFoundException('Notification not found');
    if (!existing.isRead) {
      await this.prisma.notification.update({ where: { id }, data: { isRead: true } });
      await this.events.publishAsync(
        createDomainEvent<NotificationDomainEventPayload>(
          DOMAIN_EVENTS.NOTIFICATION_READ,
          { userId, notificationId: id },
          this.correlation.getId(),
        ),
      );
    }
    return this.toItem(
      existing.id,
      existing.userId,
      existing.type,
      existing.payload,
      true,
      existing.createdAt,
    );
  }

  async markAllRead(userId: string): Promise<number> {
    const result = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    if (result.count > 0) {
      await this.events.publishAsync(
        createDomainEvent<NotificationDomainEventPayload>(
          DOMAIN_EVENTS.NOTIFICATION_READ,
          { userId, count: result.count },
          this.correlation.getId(),
        ),
      );
    }
    return result.count;
  }

  async delete(userId: string, id: string): Promise<void> {
    const existing = await this.prisma.notification.findFirst({ where: { id, userId } });
    if (!existing) throw new NotFoundException('Notification not found');
    await this.prisma.notification.delete({ where: { id } });
    await this.events.publishAsync(
      createDomainEvent<NotificationDomainEventPayload>(
        DOMAIN_EVENTS.NOTIFICATION_DELETED,
        { userId, notificationId: id },
        this.correlation.getId(),
      ),
    );
  }

  async create(input: CreateNotificationInput): Promise<NotificationItem | null> {
    const payload = parseNotificationPayload(input.payload, this.config.app.frontendUrl);
    if (await this.isDuplicate(input, payload)) return null;

    const result = await this.inApp.deliver({
      userId: input.userId,
      type: input.type,
      payload,
      email: input.email,
      userName: input.userName,
    });
    if (!result.notificationId) return null;

    await this.events.publishAsync(
      createDomainEvent<NotificationDomainEventPayload>(
        DOMAIN_EVENTS.NOTIFICATION_CREATED,
        {
          userId: input.userId,
          notificationId: result.notificationId,
          type: input.type,
        },
        this.correlation.getId(),
      ),
    );

    try {
      await this.email.deliver({
        userId: input.userId,
        notificationId: result.notificationId,
        type: input.type,
        payload,
        email: input.email,
        userName: input.userName,
      });
    } catch (error: unknown) {
      this.logger.warn(
        `Notification email could not be queued: ${error instanceof Error ? error.message : 'unknown error'}`,
        NotificationService.name,
      );
    }

    return this.toItem(
      result.notificationId,
      input.userId,
      input.type,
      payload as unknown as Prisma.JsonValue,
      false,
      new Date(),
    );
  }

  async fanOut(inputs: CreateNotificationInput[]): Promise<number> {
    let created = 0;
    for (const input of inputs) {
      const result = await this.create(input);
      if (result) created += 1;
    }
    return created;
  }

  async processDailySummary(): Promise<number> {
    const now = new Date();
    const horizon = new Date(now.getTime() + 48 * 60 * 60 * 1000);
    const tasks = await this.prisma.task.findMany({
      where: {
        deletedAt: null,
        status: { not: TaskStatus.done },
        dueDate: { gte: now, lte: horizon },
        assigneeId: { not: null },
        project: { deletedAt: null },
      },
      select: {
        id: true,
        projectId: true,
        title: true,
        dueDate: true,
        assignee: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            isActive: true,
            deletedAt: true,
          },
        },
        project: { select: { name: true } },
      },
      take: 500,
    });

    let created = 0;
    for (const task of tasks) {
      const assignee = task.assignee;
      if (!assignee || !assignee.isActive || assignee.deletedAt) continue;
      const dueDate = task.dueDate?.toISOString().slice(0, 10) ?? 'unknown';
      const result = await this.create({
        userId: assignee.id,
        type: NotificationType.due_soon,
        dedupe: { field: 'taskId', value: task.id },
        email: assignee.email,
        userName: `${assignee.firstName} ${assignee.lastName}`.trim(),
        payload: {
          title: `Task due ${dueDate}`,
          message: `${task.title} in ${task.project.name} is due on ${dueDate}.`,
          actionUrl: `/projects/${task.projectId}/tasks/${task.id}`,
          taskId: task.id,
          projectId: task.projectId,
          dueDate,
        },
      });
      if (result) created += 1;
    }
    return created;
  }

  async processDueSoon(event: DueSoonDomainEventPayload): Promise<void> {
    const task = await this.prisma.task.findFirst({
      where: { id: event.taskId, deletedAt: null, status: { not: TaskStatus.done } },
      select: {
        id: true,
        projectId: true,
        title: true,
        dueDate: true,
        assignee: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            isActive: true,
            deletedAt: true,
          },
        },
        project: { select: { name: true } },
      },
    });
    if (!task?.assignee || !task.assignee.isActive || task.assignee.deletedAt) return;
    const member = await this.prisma.projectMember.findUnique({
      where: {
        projectId_userId: { projectId: task.projectId, userId: task.assignee.id },
      },
    });
    if (!member) return;
    await this.create({
      userId: task.assignee.id,
      type: NotificationType.due_soon,
      dedupe: { field: 'taskId', value: task.id },
      email: task.assignee.email,
      userName: `${task.assignee.firstName} ${task.assignee.lastName}`.trim(),
      payload: {
        title: 'Task due soon',
        message: `${task.title} in ${task.project.name} is due on ${event.dueDate}.`,
        actionUrl: `/projects/${task.projectId}/tasks/${task.id}`,
        taskId: task.id,
        projectId: task.projectId,
        dueDate: event.dueDate,
      },
    });
  }

  private async isDuplicate(
    input: CreateNotificationInput,
    payload: NotificationPayload,
  ): Promise<boolean> {
    if (!input.dedupe) return false;
    const { field, value } = input.dedupe;
    if (typeof payload[field] !== 'string' || payload[field] !== value) return false;
    const existing = await this.prisma.notification.findFirst({
      where: {
        userId: input.userId,
        type: input.type,
        createdAt: { gte: new Date(Date.now() - DEDUPE_WINDOW_MS) },
        payload: { path: [field], equals: value },
      },
      select: { id: true },
    });
    return Boolean(existing);
  }

  private toItem(
    id: string,
    userId: string,
    type: NotificationType,
    rawPayload: Prisma.JsonValue,
    isRead: boolean,
    createdAt: Date,
  ): NotificationItem {
    let payload: NotificationPayload;
    try {
      payload = parseNotificationPayload(rawPayload, this.config.app.frontendUrl);
    } catch {
      payload = {
        title: 'Notification',
        message: 'Open DelFlow to review this update.',
        actionUrl: '/',
      };
    }
    return { id, userId, type, payload, isRead, createdAt };
  }
}
