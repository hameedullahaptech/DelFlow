import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';
import { ProjectAccessService } from '../projects/project-access.service';
import type { ListActivityDto } from './dto/activity.dto';

export interface ActivityActor {
  id: string;
  name: string;
}

export interface ActivityItem {
  id: string;
  action: string;
  description: string;
  entityType: string;
  entityId: string;
  actor: ActivityActor | null;
  createdAt: Date;
}

const ENTITY_TYPES: Record<string, string> = {
  project: 'project',
  project_member: 'member',
  task: 'task',
  task_comment: 'comment',
  attachment: 'attachment',
};

const DESCRIPTIONS: Record<string, string> = {
  'project.created': 'created the project',
  'project.updated': 'updated the project',
  'project.deleted': 'deleted the project',
  'project.member_added': 'added a project member',
  'project.member_removed': 'removed a project member',
  'project.member_role_changed': 'changed a member role',
  'task.created': 'created the task',
  'task.updated': 'updated the task',
  'task.deleted': 'deleted the task',
  'comment.created': 'added a comment',
  'comment.updated': 'updated a comment',
  'comment.deleted': 'deleted a comment',
  'attachment.uploaded': 'uploaded an attachment',
  'attachment.deleted': 'deleted an attachment',
};

@Injectable()
export class ActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
  ) {}

  async listProject(
    projectId: string,
    userId: string,
    query: ListActivityDto,
  ): Promise<{ items: ActivityItem[]; meta: { total: number; page: number; pageSize: number } }> {
    await this.access.context(projectId, userId);
    return this.paginate({ projectId }, query);
  }

  async listTask(
    taskId: string,
    userId: string,
    query: ListActivityDto,
  ): Promise<{ items: ActivityItem[]; meta: { total: number; page: number; pageSize: number } }> {
    const task = await this.prisma.task.findFirst({ where: { id: taskId, deletedAt: null } });
    if (!task) throw new NotFoundException('Task not found');
    await this.access.context(task.projectId, userId);
    return this.paginate({ taskId }, query);
  }

  async recent(userId: string, limit = 10): Promise<ActivityItem[]> {
    const memberships = await this.prisma.projectMember.findMany({
      where: { userId, project: { deletedAt: null } },
      select: { projectId: true },
    });
    const projectIds = memberships.map((membership) => membership.projectId);
    if (projectIds.length === 0) return [];
    const logs = await this.prisma.auditLog.findMany({
      where: { projectId: { in: projectIds } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: Math.min(Math.max(limit, 1), 50),
    });
    return this.toItems(logs);
  }

  private async paginate(
    where: Prisma.AuditLogWhereInput,
    query: ListActivityDto,
  ): Promise<{ items: ActivityItem[]; meta: { total: number; page: number; pageSize: number } }> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const [logs, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return {
      items: await this.toItems(logs),
      meta: { total, page, pageSize },
    };
  }

  private async toItems(
    logs: Array<{
      id: string;
      userId: string | null;
      action: string;
      module: string;
      entityId: string;
      createdAt: Date;
    }>,
  ): Promise<ActivityItem[]> {
    const actorIds = [
      ...new Set(logs.map((log) => log.userId).filter((id): id is string => Boolean(id))),
    ];
    const users = actorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, firstName: true, lastName: true },
        })
      : [];
    const actors = new Map(
      users.map((user) => [user.id, `${user.firstName} ${user.lastName}`.trim()]),
    );
    return logs.map((log) => ({
      id: log.id,
      action: log.action,
      description: DESCRIPTIONS[log.action] ?? 'made an update',
      entityType: ENTITY_TYPES[log.module] ?? 'record',
      entityId: log.entityId,
      actor:
        log.userId && actors.has(log.userId)
          ? { id: log.userId, name: actors.get(log.userId) as string }
          : null,
      createdAt: log.createdAt,
    }));
  }
}
