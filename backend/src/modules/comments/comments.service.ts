import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TaskComment, TaskPriority, TaskStatus } from '@prisma/client';
import { ClockService } from '../../common/services/clock.service';
import { CorrelationContextService } from '../../common/services/correlation-context.service';
import { Phase2AuditService } from '../../common/services/phase2-audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import {
  createDomainEvent,
  DOMAIN_EVENTS,
  type CommentDomainEventPayload,
} from '../../events/domain-events';
import { EventBusService } from '../../events/event-bus.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { ProjectPolicyService } from '../projects/project-policy.service';
import { CommentSanitizerService } from './comment-sanitizer.service';
import type { CreateCommentDto, ListCommentsDto, UpdateCommentDto } from './dto/comment.dto';

export const COMMENT_EDIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_COMMENT_LENGTH = 5000;

export interface CommentItem {
  id: string;
  taskId: string;
  authorId: string;
  content: string;
  rawContent: string;
  mentionUserIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly policy: ProjectPolicyService,
    private readonly sanitizer: CommentSanitizerService,
    private readonly clock: ClockService,
    private readonly audit: Phase2AuditService,
    private readonly correlation: CorrelationContextService,
    private readonly events: EventBusService,
  ) {}

  async create(taskId: string, input: CreateCommentDto, actorId: string): Promise<CommentItem> {
    const { context, task } = await this.resolve(taskId, actorId);
    this.policy.assertCan(context.role, 'comment.create');
    this.policy.assertWritable(context.status, context.role);

    const prepared = await this.prepareContent(input.content, context.projectId);
    const comment = await this.prisma.taskComment.create({
      data: { taskId, authorId: actorId, content: prepared.html },
    });
    const newData: Record<string, unknown> = {
      taskId,
      length: prepared.plain.length,
    };
    this.audit.record('comment.created', {
      actorId,
      entityType: 'task_comment',
      entityId: comment.id,
      newData,
    });
    await this.publishAudit(
      actorId,
      context.projectId,
      comment.id,
      'task_comment',
      'comment.created',
      null,
      newData,
      taskId,
    );

    const actor = await this.prisma.user.findUnique({
      where: { id: actorId },
      select: { firstName: true, lastName: true },
    });
    const actorName = actor ? `${actor.firstName} ${actor.lastName}`.trim() : 'A teammate';
    await this.events.publishAsync(
      createDomainEvent<CommentDomainEventPayload>(
        DOMAIN_EVENTS.COMMENT_CREATED,
        {
          commentId: comment.id,
          taskId,
          projectId: context.projectId,
          actorId,
          actorName,
          taskTitle: task.title,
          projectName: context.project.name,
          commentPreview: prepared.plain.slice(0, 500),
          mentionUserIds: prepared.mentions.map((mention) => mention.userId),
        },
        this.correlation.getId(),
      ),
    );
    return this.toItem(comment);
  }

  async list(
    taskId: string,
    userId: string,
    query: ListCommentsDto,
  ): Promise<{
    items: CommentItem[];
    meta: { total: number; page: number; pageSize: number };
  }> {
    await this.resolve(taskId, userId);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const where = { taskId, deletedAt: null };
    const [comments, total] = await this.prisma.$transaction([
      this.prisma.taskComment.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.taskComment.count({ where }),
    ]);
    return {
      items: comments.map((comment) => this.toItem(comment)),
      meta: { total, page, pageSize },
    };
  }

  async update(commentId: string, input: UpdateCommentDto, actorId: string): Promise<CommentItem> {
    const { comment, context } = await this.resolveComment(commentId, actorId);
    const withinWindow = this.withinWindow(comment);
    this.policy.assertCanEditComment(
      context.role,
      context.status,
      comment.authorId === actorId,
      withinWindow,
    );

    const prepared = await this.prepareContent(input.content, context.projectId);
    const updated = await this.prisma.taskComment.update({
      where: { id: commentId },
      data: { content: prepared.html },
    });
    const oldData: Record<string, unknown> = { length: comment.content.length };
    const newData: Record<string, unknown> = { length: prepared.html.length };
    this.audit.record('comment.updated', {
      actorId,
      entityType: 'task_comment',
      entityId: commentId,
      oldData,
      newData,
    });
    await this.publishAudit(
      actorId,
      context.projectId,
      commentId,
      'task_comment',
      'comment.updated',
      oldData,
      newData,
      comment.taskId,
    );
    return this.toItem(updated);
  }

  async softDelete(commentId: string, actorId: string): Promise<void> {
    const { comment, context } = await this.resolveComment(commentId, actorId);
    this.policy.assertCanDeleteComment(
      context.role,
      context.status,
      comment.authorId === actorId,
      this.withinWindow(comment),
    );
    await this.prisma.taskComment.update({
      where: { id: commentId },
      data: { deletedAt: this.clock.date() },
    });
    const oldData: Record<string, unknown> = { taskId: comment.taskId };
    this.audit.record('comment.deleted', {
      actorId,
      entityType: 'task_comment',
      entityId: commentId,
      oldData,
    });
    await this.publishAudit(
      actorId,
      context.projectId,
      commentId,
      'task_comment',
      'comment.deleted',
      oldData,
      null,
      comment.taskId,
    );
  }

  private withinWindow(comment: TaskComment): boolean {
    const age = this.clock.now() - comment.createdAt.getTime();
    return age >= 0 && age <= COMMENT_EDIT_WINDOW_MS;
  }

  private async prepareContent(
    raw: string,
    projectId: string,
  ): Promise<{ html: string; plain: string; mentions: { userId: string; displayName: string }[] }> {
    const trimmed = raw.trim();
    if (trimmed.length < 1 || trimmed.length > MAX_COMMENT_LENGTH) {
      throw new BadRequestException('Comment content must be between 1 and 5000 characters');
    }
    const parsed = this.sanitizer.parseMentions(trimmed);
    const valid = await this.prisma.projectMember.findMany({
      where: {
        projectId,
        userId: { in: parsed.map((mention) => mention.userId) },
        user: { isActive: true, deletedAt: null },
      },
      select: { userId: true },
    });
    const validIds = valid.map((member) => member.userId);
    return this.sanitizer.sanitize(trimmed, validIds);
  }

  private async resolve(
    taskId: string,
    userId: string,
  ): Promise<{
    context: Awaited<ReturnType<ProjectAccessService['context']>>;
    task: {
      id: string;
      projectId: string;
      title: string;
      status: TaskStatus;
      priority: TaskPriority;
      assigneeId: string | null;
    };
  }> {
    const task = await this.prisma.task.findFirst({ where: { id: taskId, deletedAt: null } });
    if (!task) throw new NotFoundException('Task not found');
    const context = await this.access.context(task.projectId, userId);
    return { context, task };
  }

  private async resolveComment(
    commentId: string,
    userId: string,
  ): Promise<{
    comment: TaskComment;
    context: Awaited<ReturnType<ProjectAccessService['context']>>;
  }> {
    const comment = await this.prisma.taskComment.findFirst({
      where: { id: commentId, deletedAt: null },
    });
    if (!comment) throw new NotFoundException('Comment not found');
    const { context } = await this.resolve(comment.taskId, userId);
    return { comment, context };
  }

  private toItem(comment: TaskComment): CommentItem {
    const mentionUserIds = [
      ...new Set(
        [...comment.content.matchAll(/data-user-id="([0-9a-fA-F-]{36})"/g)].map(
          (match) => match[1] as string,
        ),
      ),
    ];
    return {
      id: comment.id,
      taskId: comment.taskId,
      authorId: comment.authorId,
      content: comment.content,
      rawContent: comment.content.replace(/<[^>]*>/g, ''),
      mentionUserIds,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    };
  }

  private async publishAudit(
    actorId: string,
    projectId: string | null,
    entityId: string,
    module: string,
    action: string,
    oldData: Record<string, unknown> | null,
    newData: Record<string, unknown> | null,
    taskId: string | null,
  ): Promise<void> {
    await this.events.publishAsync(
      createDomainEvent(
        DOMAIN_EVENTS.AUDIT_RECORDED,
        {
          actorId,
          projectId,
          taskId,
          module,
          action,
          entityId,
          oldData,
          newData,
        },
        this.correlation.getId(),
      ),
    );
  }
}
