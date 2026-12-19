import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Task, TaskPriority, TaskStatus } from '@prisma/client';
import { ClockService } from '../../common/services/clock.service';
import { CorrelationContextService } from '../../common/services/correlation-context.service';
import { Phase2AuditService } from '../../common/services/phase2-audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import {
  createDomainEvent,
  DOMAIN_EVENTS,
  type TaskDomainEventPayload,
} from '../../events/domain-events';
import { EventBusService } from '../../events/event-bus.service';
import { ProjectAccessService, type ProjectContext } from '../projects/project-access.service';
import { ProjectPolicyService } from '../projects/project-policy.service';
import type { CreateTaskDto, ListTasksDto, UpdateTaskDto } from './dto/task.dto';

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly policy: ProjectPolicyService,
    private readonly clock: ClockService,
    private readonly audit: Phase2AuditService,
    private readonly correlation: CorrelationContextService,
    private readonly events: EventBusService,
  ) {}

  async create(projectId: string, input: CreateTaskDto, actorId: string): Promise<Task> {
    const context = await this.access.assertWritable(projectId, actorId);
    this.policy.assertCan(context.role, 'task.create');

    const assigneeId = input.assigneeId ?? null;
    await this.access.assertAssignee(projectId, assigneeId);
    const dueDate = this.parseDueDate(input.dueDate, true);

    const task = await this.prisma.task.create({
      data: {
        projectId,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        status: input.status ?? TaskStatus.todo,
        priority: input.priority ?? TaskPriority.medium,
        assigneeId,
        createdBy: actorId,
        dueDate,
        completedAt: input.status === TaskStatus.done ? this.clock.date() : null,
      },
    });

    const newData: Record<string, unknown> = {
      projectId,
      title: task.title,
      status: task.status,
      priority: task.priority,
      assigneeId,
    };
    this.audit.record('task.created', { actorId, entityType: 'task', entityId: task.id, newData });
    await this.publishAudit(
      actorId,
      projectId,
      task.id,
      'task',
      'task.created',
      null,
      newData,
      task.id,
    );
    await this.events.publishAsync(
      createDomainEvent<TaskDomainEventPayload>(
        DOMAIN_EVENTS.TASK_CREATED,
        {
          taskId: task.id,
          projectId,
          actorId,
          taskTitle: task.title,
          projectName: context.project.name,
          assigneeId,
          status: task.status,
          priority: task.priority,
          dueDate: this.isoOrNull(task.dueDate),
        },
        this.correlation.getId(),
      ),
    );
    return task;
  }

  async list(
    projectId: string,
    userId: string,
    query: ListTasksDto,
  ): Promise<{
    items: Task[];
    meta: { total: number; page: number; pageSize: number };
  }> {
    await this.access.context(projectId, userId);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const sort = query.sort ?? 'updatedAt';
    const order = query.order ?? 'desc';

    if (query.assigneeId && !(await this.access.memberRole(projectId, query.assigneeId))) {
      return { items: [], meta: { total: 0, page, pageSize } };
    }

    const where: Prisma.TaskWhereInput = {
      projectId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
      ...(query.assigneeId ? { assigneeId: query.assigneeId } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.dueAfter || query.dueBefore
        ? {
            dueDate: {
              ...(query.dueAfter ? { gte: new Date(query.dueAfter) } : {}),
              ...(query.dueBefore ? { lte: new Date(query.dueBefore) } : {}),
            },
          }
        : {}),
    };

    const [tasks, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        orderBy: { [sort]: order },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.task.count({ where }),
    ]);
    return { items: tasks, meta: { total, page, pageSize } };
  }

  async findById(taskId: string, userId: string): Promise<Task> {
    const { task } = await this.resolve(taskId, userId);
    return task;
  }

  async update(taskId: string, input: UpdateTaskDto, actorId: string): Promise<Task> {
    const { task, context } = await this.resolve(taskId, actorId);
    this.policy.assertCanEditTask(context.role, context.status, task.createdBy === actorId);

    const oldData: Record<string, unknown> = {};
    const data: Prisma.TaskUncheckedUpdateInput = {};

    if (input.title !== undefined) {
      const title = input.title.trim();
      if (!title) throw new BadRequestException('Task title cannot be empty');
      if (title !== task.title) {
        oldData.title = task.title;
        data.title = title;
      }
    }
    if (input.description !== undefined) {
      const description = input.description?.trim() || null;
      if (description !== task.description) {
        oldData.description = task.description;
        data.description = description;
      }
    }
    if (input.priority !== undefined && input.priority !== task.priority) {
      oldData.priority = task.priority;
      data.priority = input.priority;
    }
    if (input.status !== undefined && input.status !== task.status) {
      oldData.status = task.status;
      data.status = input.status;
      oldData.completedAt = task.completedAt;
      data.completedAt = input.status === TaskStatus.done ? this.clock.date() : null;
    }
    if (input.assigneeId !== undefined && input.assigneeId !== task.assigneeId) {
      await this.access.assertAssignee(task.projectId, input.assigneeId);
      oldData.assigneeId = task.assigneeId;
      data.assigneeId = input.assigneeId;
    }
    if (input.dueDate !== undefined) {
      const dueDate = this.parseDueDate(input.dueDate, false);
      if (!this.sameDate(dueDate, task.dueDate)) {
        oldData.dueDate = task.dueDate;
        data.dueDate = dueDate;
      }
    }

    if (Object.keys(data).length === 0) return task;

    const updated = await this.prisma.task.update({ where: { id: taskId }, data });
    const newData = data as Record<string, unknown>;
    this.audit.record('task.updated', {
      actorId,
      entityType: 'task',
      entityId: taskId,
      oldData,
      newData,
    });
    await this.publishAudit(
      actorId,
      task.projectId,
      taskId,
      'task',
      'task.updated',
      oldData,
      newData,
      taskId,
    );

    await this.events.publishAsync(
      createDomainEvent<TaskDomainEventPayload>(
        DOMAIN_EVENTS.TASK_UPDATED,
        {
          taskId,
          projectId: task.projectId,
          actorId,
          taskTitle: updated.title,
          projectName: context.project.name,
          status: updated.status,
          previousStatus: task.status,
          assigneeId: updated.assigneeId,
          previousAssigneeId: task.assigneeId,
          priority: updated.priority,
          previousPriority: task.priority,
          dueDate: this.isoOrNull(updated.dueDate),
          previousDueDate: this.isoOrNull(task.dueDate),
        },
        this.correlation.getId(),
      ),
    );

    if (data.assigneeId !== undefined && data.assigneeId !== null) {
      await this.events.publishAsync(
        createDomainEvent<TaskDomainEventPayload>(
          DOMAIN_EVENTS.TASK_ASSIGNED,
          {
            taskId,
            projectId: task.projectId,
            actorId,
            taskTitle: updated.title,
            projectName: context.project.name,
            assigneeId: updated.assigneeId,
            previousAssigneeId: task.assigneeId,
            status: updated.status,
          },
          this.correlation.getId(),
        ),
      );
    }
    if (data.status !== undefined) {
      await this.events.publishAsync(
        createDomainEvent<TaskDomainEventPayload>(
          DOMAIN_EVENTS.TASK_STATUS_CHANGED,
          {
            taskId,
            projectId: task.projectId,
            actorId,
            taskTitle: updated.title,
            projectName: context.project.name,
            assigneeId: updated.assigneeId,
            status: updated.status,
            previousStatus: task.status,
          },
          this.correlation.getId(),
        ),
      );
    }
    return updated;
  }

  async updateStatus(taskId: string, status: TaskStatus, actorId: string): Promise<Task> {
    return this.update(taskId, { status }, actorId);
  }

  async updatePriority(taskId: string, priority: TaskPriority, actorId: string): Promise<Task> {
    return this.update(taskId, { priority }, actorId);
  }

  async softDelete(taskId: string, actorId: string): Promise<void> {
    const { task, context } = await this.resolve(taskId, actorId);
    this.policy.assertCanDeleteTask(context.role, context.status, task.createdBy === actorId);
    const now = this.clock.date();
    await this.prisma.$transaction(async (tx) => {
      await tx.task.update({ where: { id: taskId }, data: { deletedAt: now } });
      await tx.taskComment.updateMany({
        where: { taskId, deletedAt: null },
        data: { deletedAt: now },
      });
      await tx.taskAttachment.updateMany({
        where: { taskId, deletedAt: null },
        data: { deletedAt: now },
      });
    });
    const oldData: Record<string, unknown> = { title: task.title, status: task.status };
    this.audit.record('task.deleted', {
      actorId,
      entityType: 'task',
      entityId: taskId,
      oldData,
    });
    await this.publishAudit(
      actorId,
      task.projectId,
      taskId,
      'task',
      'task.deleted',
      oldData,
      null,
      taskId,
    );
    await this.events.publishAsync(
      createDomainEvent<TaskDomainEventPayload>(
        DOMAIN_EVENTS.TASK_DELETED,
        {
          taskId,
          projectId: task.projectId,
          actorId,
          taskTitle: task.title,
          projectName: context.project.name,
          assigneeId: task.assigneeId,
          status: task.status,
        },
        this.correlation.getId(),
      ),
    );
  }

  async resolveForMember(
    taskId: string,
    userId: string,
  ): Promise<{ task: Task; context: ProjectContext }> {
    return this.resolve(taskId, userId);
  }

  private async resolve(
    taskId: string,
    userId: string,
  ): Promise<{ task: Task; context: ProjectContext }> {
    const task = await this.prisma.task.findFirst({ where: { id: taskId, deletedAt: null } });
    if (!task) throw new NotFoundException('Task not found');
    const context = await this.access.context(task.projectId, userId);
    return { task, context };
  }

  private parseDueDate(value: string | null | undefined, isCreate: boolean): Date | null {
    if (value === undefined) return null;
    if (value === null) return null;
    const datePart = value.slice(0, 10);
    const parsed = new Date(`${datePart}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime())) throw new BadRequestException('Invalid due date');
    if (isCreate) {
      const now = this.clock.date();
      const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
      if (parsed.getTime() < today) {
        throw new BadRequestException('Due date cannot be in the past');
      }
    }
    return parsed;
  }

  private sameDate(a: Date | null, b: Date | null): boolean {
    if (a === null || b === null) return a === b;
    return a.getTime() === b.getTime();
  }

  private isoOrNull(value: Date | null): string | null {
    return value ? value.toISOString().slice(0, 10) : null;
  }

  private async publishAudit(
    actorId: string,
    projectId: string | null,
    entityId: string,
    module: string,
    action: string,
    oldData: Record<string, unknown> | null,
    newData: Record<string, unknown> | null,
    taskId: string | null = null,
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
