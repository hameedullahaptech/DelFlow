import { Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import { JsonLoggerService } from '../../common/utils/json-logger.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import type { DomainEvent } from '../../events/domain-event.interface';
import {
  DOMAIN_EVENTS,
  type CommentDomainEventPayload,
  type DueSoonDomainEventPayload,
  type ProjectMemberDomainEventPayload,
  type TaskDomainEventPayload,
} from '../../events/domain-events';
import { EventBusService } from '../../events/event-bus.service';
import { formatStatus } from './notification-payload';
import { NotificationService } from './notification.service';

interface Recipient {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
}

@Injectable()
export class NotificationEventListener implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly unsubscribers: (() => void)[] = [];

  constructor(
    private readonly events: EventBusService,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
    private readonly logger: JsonLoggerService,
  ) {}

  onApplicationBootstrap(): void {
    this.subscribe<TaskDomainEventPayload>(DOMAIN_EVENTS.TASK_CREATED, async (payload) => {
      await this.taskAssignment(payload);
    });
    this.subscribe<TaskDomainEventPayload>(DOMAIN_EVENTS.TASK_ASSIGNED, async (payload) => {
      await this.taskAssignment(payload);
    });
    this.subscribe<TaskDomainEventPayload>(DOMAIN_EVENTS.TASK_STATUS_CHANGED, async (payload) => {
      await this.taskStatusChanged(payload);
    });
    this.subscribe<CommentDomainEventPayload>(DOMAIN_EVENTS.COMMENT_CREATED, async (payload) => {
      await this.commentMention(payload);
    });
    this.subscribe<ProjectMemberDomainEventPayload>(
      DOMAIN_EVENTS.PROJECT_MEMBER_ADDED,
      async (payload) => {
        await this.projectInvite(payload);
      },
    );
    this.subscribe<DueSoonDomainEventPayload>(DOMAIN_EVENTS.TASK_DUE_SOON, async (payload) => {
      await this.notifications.processDueSoon(payload);
    });
  }

  onModuleDestroy(): void {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers.length = 0;
  }

  private subscribe<TPayload>(type: string, handler: (payload: TPayload) => Promise<void>): void {
    this.unsubscribers.push(
      this.events.subscribeAsync<DomainEvent<TPayload>>(type, async (event) => {
        try {
          await handler(event.payload);
        } catch (error: unknown) {
          this.logger.warn(
            `Notification listener failed for ${type}: ${
              error instanceof Error ? error.message : 'unknown error'
            }`,
            NotificationEventListener.name,
          );
        }
      }),
    );
  }

  private async actorName(actorId: string): Promise<string> {
    const actor = await this.prisma.user.findUnique({
      where: { id: actorId },
      select: { firstName: true, lastName: true },
    });
    return actor ? `${actor.firstName} ${actor.lastName}`.trim() : 'A teammate';
  }

  private async recipient(projectId: string, userId: string): Promise<Recipient | null> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, isActive: true, deletedAt: null },
      select: { id: true, email: true, firstName: true, lastName: true },
    });
    if (!user) return null;
    const member = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { id: true },
    });
    return member ? user : null;
  }

  private async taskAssignment(payload: TaskDomainEventPayload): Promise<void> {
    const targetId = payload.assigneeId;
    if (!targetId || targetId === payload.actorId) return;
    const recipient = await this.recipient(payload.projectId, targetId);
    if (!recipient) return;
    const actorName = await this.actorName(payload.actorId);
    await this.notifications.create({
      userId: recipient.id,
      type: NotificationType.task_assigned,
      dedupe: { field: 'taskId', value: payload.taskId },
      email: recipient.email,
      userName: `${recipient.firstName} ${recipient.lastName}`.trim(),
      payload: {
        title: `Assigned to ${payload.taskTitle}`,
        message: `${actorName} assigned you to ${payload.taskTitle} in ${payload.projectName}.`,
        actionUrl: `/projects/${payload.projectId}/tasks/${payload.taskId}`,
        taskId: payload.taskId,
        projectId: payload.projectId,
        actorId: payload.actorId,
      },
    });
  }

  private async taskStatusChanged(payload: TaskDomainEventPayload): Promise<void> {
    const targetId = payload.assigneeId;
    if (!targetId || targetId === payload.actorId || !payload.status) return;
    const recipient = await this.recipient(payload.projectId, targetId);
    if (!recipient) return;
    const actorName = await this.actorName(payload.actorId);
    await this.notifications.create({
      userId: recipient.id,
      type: NotificationType.task_status_changed,
      dedupe: { field: 'taskId', value: payload.taskId },
      email: recipient.email,
      userName: `${recipient.firstName} ${recipient.lastName}`.trim(),
      payload: {
        title: `${payload.taskTitle} moved to ${formatStatus(payload.status)}`,
        message: `${actorName} changed ${payload.taskTitle} to ${formatStatus(payload.status)} in ${payload.projectName}.`,
        actionUrl: `/projects/${payload.projectId}/tasks/${payload.taskId}`,
        taskId: payload.taskId,
        projectId: payload.projectId,
        actorId: payload.actorId,
        oldStatus: payload.previousStatus,
        newStatus: payload.status,
      },
    });
  }

  private async commentMention(payload: CommentDomainEventPayload): Promise<void> {
    const mentionIds = [...new Set(payload.mentionUserIds)].filter(
      (userId) => userId !== payload.actorId,
    );
    if (mentionIds.length === 0) return;
    const members = await this.prisma.projectMember.findMany({
      where: {
        projectId: payload.projectId,
        userId: { in: mentionIds },
        user: { isActive: true, deletedAt: null },
      },
      select: {
        userId: true,
        user: { select: { email: true, firstName: true, lastName: true } },
      },
    });
    for (const member of members) {
      await this.notifications.create({
        userId: member.userId,
        type: NotificationType.comment_mention,
        dedupe: { field: 'commentId', value: payload.commentId },
        email: member.user.email,
        userName: `${member.user.firstName} ${member.user.lastName}`.trim(),
        payload: {
          title: `Mentioned in ${payload.taskTitle}`,
          message: `${payload.actorName} mentioned you in ${payload.taskTitle}: ${payload.commentPreview}`,
          actionUrl: `/projects/${payload.projectId}/tasks/${payload.taskId}`,
          taskId: payload.taskId,
          projectId: payload.projectId,
          actorId: payload.actorId,
          commentId: payload.commentId,
          commentPreview: payload.commentPreview,
        },
      });
    }
  }

  private async projectInvite(payload: ProjectMemberDomainEventPayload): Promise<void> {
    if (payload.userId === payload.actorId) return;
    const recipient = await this.recipient(payload.projectId, payload.userId);
    if (!recipient) return;
    const actorName = await this.actorName(payload.actorId);
    await this.notifications.create({
      userId: recipient.id,
      type: NotificationType.project_invite,
      dedupe: { field: 'projectId', value: payload.projectId },
      email: recipient.email,
      userName: `${recipient.firstName} ${recipient.lastName}`.trim(),
      payload: {
        title: `Invited to ${payload.projectName}`,
        message: `${actorName} added you to the project ${payload.projectName}.`,
        actionUrl: `/projects/${payload.projectId}`,
        projectId: payload.projectId,
        actorId: payload.actorId,
      },
    });
  }
}
