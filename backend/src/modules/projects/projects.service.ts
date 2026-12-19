import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ProjectRole, ProjectStatus } from '@prisma/client';
import { ClockService } from '../../common/services/clock.service';
import { CorrelationContextService } from '../../common/services/correlation-context.service';
import { Phase2AuditService } from '../../common/services/phase2-audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import {
  createDomainEvent,
  DOMAIN_EVENTS,
  type ProjectDomainEventPayload,
  type ProjectMemberDomainEventPayload,
} from '../../events/domain-events';
import { EventBusService } from '../../events/event-bus.service';
import { ProjectAccessService } from './project-access.service';
import { ProjectPolicyService } from './project-policy.service';
import type {
  AddProjectMemberDto,
  CreateProjectDto,
  ListProjectsDto,
  UpdateProjectDto,
} from './dto/project.dto';

export interface ProjectListItem {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  ownerId: string;
  viewerRole: ProjectRole;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectMemberItem {
  id: string;
  projectId: string;
  userId: string;
  role: ProjectRole;
  joinedAt: Date;
  email: string;
  firstName: string;
  lastName: string;
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly policy: ProjectPolicyService,
    private readonly clock: ClockService,
    private readonly audit: Phase2AuditService,
    private readonly correlation: CorrelationContextService,
    private readonly events: EventBusService,
  ) {}

  async create(input: CreateProjectDto, actorId: string): Promise<ProjectListItem> {
    const project = await this.prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          name: input.name.trim(),
          description: input.description?.trim() || null,
          ownerId: actorId,
          members: {
            create: { userId: actorId, role: ProjectRole.owner },
          },
        },
      });
      return created;
    });
    this.audit.record('project.created', {
      actorId,
      entityType: 'project',
      entityId: project.id,
      newData: { name: project.name, status: project.status },
    });
    await this.publishAudit(actorId, project.id, project.id, 'project', 'project.created', null, {
      name: project.name,
      status: project.status,
    });
    await this.events.publishAsync(
      createDomainEvent<ProjectDomainEventPayload>(
        DOMAIN_EVENTS.PROJECT_CREATED,
        { projectId: project.id, actorId, projectName: project.name },
        this.correlation.getId(),
      ),
    );
    return { ...project, viewerRole: ProjectRole.owner };
  }

  async list(
    userId: string,
    query: ListProjectsDto,
  ): Promise<{
    items: ProjectListItem[];
    meta: { total: number; page: number; pageSize: number };
  }> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const sort = query.sort ?? 'updatedAt';
    const order = query.order ?? 'desc';
    const where: Prisma.ProjectWhereInput = {
      deletedAt: null,
      members: { some: { userId } },
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [projects, total] = await this.prisma.$transaction([
      this.prisma.project.findMany({
        where,
        orderBy: { [sort]: order },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          members: { where: { userId }, select: { role: true }, take: 1 },
        },
      }),
      this.prisma.project.count({ where }),
    ]);

    return {
      items: projects.map((project) => ({
        id: project.id,
        name: project.name,
        description: project.description,
        status: project.status,
        ownerId: project.ownerId,
        viewerRole: project.members[0]?.role ?? ProjectRole.viewer,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
      })),
      meta: { total, page, pageSize },
    };
  }

  async findById(projectId: string, userId: string): Promise<ProjectListItem> {
    const context = await this.access.context(projectId, userId);
    return {
      id: context.project.id,
      name: context.project.name,
      description: context.project.description,
      status: context.project.status,
      ownerId: context.project.ownerId,
      viewerRole: context.role,
      createdAt: context.project.createdAt,
      updatedAt: context.project.updatedAt,
    };
  }

  async update(
    projectId: string,
    input: UpdateProjectDto,
    actorId: string,
  ): Promise<ProjectListItem> {
    const context = await this.access.context(projectId, actorId);
    this.policy.assertCanUpdateProject(context.role, context.status);

    const oldData: Record<string, unknown> = {};
    const data: Prisma.ProjectUpdateInput = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new BadRequestException('Project name cannot be empty');
      oldData.name = context.project.name;
      data.name = name;
    }
    if (input.description !== undefined) {
      oldData.description = context.project.description;
      data.description = input.description?.trim() || null;
    }
    if (input.status !== undefined) {
      oldData.status = context.project.status;
      data.status = input.status;
    }

    if (Object.keys(data).length === 0) return this.findById(projectId, actorId);

    const updated = await this.prisma.project.update({ where: { id: projectId }, data });
    this.audit.record('project.updated', {
      actorId,
      entityType: 'project',
      entityId: projectId,
      oldData,
      newData: data as Record<string, unknown>,
    });
    await this.publishAudit(
      actorId,
      projectId,
      projectId,
      'project',
      'project.updated',
      oldData,
      data as Record<string, unknown>,
    );
    await this.events.publishAsync(
      createDomainEvent<ProjectDomainEventPayload>(
        DOMAIN_EVENTS.PROJECT_UPDATED,
        {
          projectId,
          actorId,
          projectName: context.project.name,
          status: data.status as string | undefined,
          previousStatus: context.status,
        },
        this.correlation.getId(),
      ),
    );
    return {
      id: updated.id,
      name: updated.name,
      description: updated.description,
      status: updated.status,
      ownerId: updated.ownerId,
      viewerRole: context.role,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    };
  }

  async softDelete(projectId: string, actorId: string): Promise<void> {
    const context = await this.access.context(projectId, actorId);
    this.policy.assertCanDeleteProject(context.role, context.status);
    const now = this.clock.date();

    await this.prisma.$transaction(async (tx) => {
      const tasks = await tx.task.findMany({
        where: { projectId, deletedAt: null },
        select: { id: true },
      });
      const taskIds = tasks.map((task) => task.id);
      await tx.project.update({
        where: { id: projectId },
        data: { deletedAt: now, status: ProjectStatus.archived },
      });
      await tx.task.updateMany({
        where: { projectId, deletedAt: null },
        data: { deletedAt: now },
      });
      if (taskIds.length > 0) {
        await tx.taskComment.updateMany({
          where: { taskId: { in: taskIds }, deletedAt: null },
          data: { deletedAt: now },
        });
        await tx.taskAttachment.updateMany({
          where: { taskId: { in: taskIds }, deletedAt: null },
          data: { deletedAt: now },
        });
      }
    });
    this.audit.record('project.deleted', {
      actorId,
      entityType: 'project',
      entityId: projectId,
      oldData: { status: context.status },
      newData: { deletedAt: now.toISOString() },
    });
    await this.publishAudit(
      actorId,
      projectId,
      projectId,
      'project',
      'project.deleted',
      { status: context.status },
      { deletedAt: now.toISOString() },
    );
    await this.events.publishAsync(
      createDomainEvent<ProjectDomainEventPayload>(
        DOMAIN_EVENTS.PROJECT_DELETED,
        { projectId, actorId, projectName: context.project.name },
        this.correlation.getId(),
      ),
    );
  }

  async listMembers(projectId: string, userId: string): Promise<ProjectMemberItem[]> {
    await this.access.context(projectId, userId);
    const members = await this.prisma.projectMember.findMany({
      where: { projectId, user: { deletedAt: null } },
      orderBy: [{ role: 'asc' }, { joinedAt: 'asc' }],
      include: { user: { select: { email: true, firstName: true, lastName: true } } },
    });
    return members.map((member) => ({
      id: member.id,
      projectId: member.projectId,
      userId: member.userId,
      role: member.role,
      joinedAt: member.joinedAt,
      email: member.user.email,
      firstName: member.user.firstName,
      lastName: member.user.lastName,
    }));
  }

  async addMember(
    projectId: string,
    input: AddProjectMemberDto,
    actorId: string,
  ): Promise<ProjectMemberItem> {
    const context = await this.access.assertWritable(projectId, actorId);
    this.policy.assertCanAddMember(context.role, input.role);

    const user = await this.prisma.user.findFirst({
      where: { id: input.userId, deletedAt: null, isActive: true },
      select: { id: true, email: true, firstName: true, lastName: true },
    });
    if (!user) throw new NotFoundException('User not found or inactive');

    const existing = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: input.userId } },
    });
    if (existing) throw new ConflictException('User is already a project member');

    const member = await this.prisma.projectMember.create({
      data: { projectId, userId: input.userId, role: input.role },
    });
    const memberNewData: Record<string, unknown> = {
      projectId,
      userId: input.userId,
      role: input.role,
    };
    this.audit.record('project.member_added', {
      actorId,
      entityType: 'project_member',
      entityId: member.id,
      newData: memberNewData,
    });
    await this.publishAudit(
      actorId,
      projectId,
      member.id,
      'project_member',
      'project.member_added',
      null,
      memberNewData,
    );
    await this.events.publishAsync(
      createDomainEvent<ProjectMemberDomainEventPayload>(
        DOMAIN_EVENTS.PROJECT_MEMBER_ADDED,
        {
          projectId,
          actorId,
          userId: input.userId,
          role: input.role,
          projectName: context.project.name,
        },
        this.correlation.getId(),
      ),
    );
    return {
      id: member.id,
      projectId: member.projectId,
      userId: member.userId,
      role: member.role,
      joinedAt: member.joinedAt,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
    };
  }

  async removeMember(projectId: string, targetUserId: string, actorId: string): Promise<void> {
    const context = await this.access.assertWritable(projectId, actorId);
    const target = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: targetUserId } },
    });
    if (!target) throw new NotFoundException('Project member not found');

    const otherOwners = await this.prisma.projectMember.count({
      where: { projectId, role: ProjectRole.owner, userId: { not: targetUserId } },
    });
    this.policy.assertCanRemoveMember(context.role, target.role, otherOwners);

    await this.prisma.$transaction(async (tx) => {
      await tx.projectMember.delete({ where: { id: target.id } });
      await tx.task.updateMany({
        where: { projectId, assigneeId: targetUserId },
        data: { assigneeId: null },
      });
    });
    const memberOldData: Record<string, unknown> = {
      projectId,
      userId: targetUserId,
      role: target.role,
    };
    this.audit.record('project.member_removed', {
      actorId,
      entityType: 'project_member',
      entityId: target.id,
      oldData: memberOldData,
    });
    await this.publishAudit(
      actorId,
      projectId,
      target.id,
      'project_member',
      'project.member_removed',
      memberOldData,
      null,
    );
    await this.events.publishAsync(
      createDomainEvent<ProjectMemberDomainEventPayload>(
        DOMAIN_EVENTS.PROJECT_MEMBER_REMOVED,
        {
          projectId,
          actorId,
          userId: targetUserId,
          role: target.role,
          projectName: context.project.name,
        },
        this.correlation.getId(),
      ),
    );
  }

  async changeMemberRole(
    projectId: string,
    targetUserId: string,
    role: ProjectRole,
    actorId: string,
  ): Promise<ProjectMemberItem> {
    const context = await this.access.assertWritable(projectId, actorId);
    this.policy.assertCanChangeMemberRole(context.role);

    const target = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId: targetUserId } },
      include: { user: { select: { email: true, firstName: true, lastName: true } } },
    });
    if (!target) throw new NotFoundException('Project member not found');

    const otherOwners = await this.prisma.projectMember.count({
      where: { projectId, role: ProjectRole.owner, userId: { not: targetUserId } },
    });
    this.policy.assertLastOwnerPreserved(target.role, role, otherOwners + 1);

    const updated = await this.prisma.projectMember.update({
      where: { id: target.id },
      data: { role },
    });
    const roleOldData: Record<string, unknown> = { role: target.role };
    const roleNewData: Record<string, unknown> = { role };
    this.audit.record('project.member_role_changed', {
      actorId,
      entityType: 'project_member',
      entityId: target.id,
      oldData: roleOldData,
      newData: roleNewData,
    });
    await this.publishAudit(
      actorId,
      projectId,
      target.id,
      'project_member',
      'project.member_role_changed',
      roleOldData,
      roleNewData,
    );
    await this.events.publishAsync(
      createDomainEvent<ProjectMemberDomainEventPayload>(
        DOMAIN_EVENTS.PROJECT_MEMBER_ROLE_CHANGED,
        {
          projectId,
          actorId,
          userId: targetUserId,
          role,
          previousRole: target.role,
          projectName: context.project.name,
        },
        this.correlation.getId(),
      ),
    );
    return {
      id: updated.id,
      projectId: updated.projectId,
      userId: updated.userId,
      role: updated.role,
      joinedAt: updated.joinedAt,
      email: target.user.email,
      firstName: target.user.firstName,
      lastName: target.user.lastName,
    };
  }

  private async publishAudit(
    actorId: string,
    projectId: string,
    entityId: string,
    module: string,
    action: string,
    oldData: Record<string, unknown> | null,
    newData: Record<string, unknown> | null,
  ): Promise<void> {
    await this.events.publishAsync(
      createDomainEvent(
        DOMAIN_EVENTS.AUDIT_RECORDED,
        {
          actorId,
          projectId,
          taskId: null,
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
