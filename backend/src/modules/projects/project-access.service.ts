import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Project, ProjectMember, ProjectRole, ProjectStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';
import { ProjectPolicyService } from './project-policy.service';

export interface ProjectContext {
  projectId: string;
  userId: string;
  role: ProjectRole;
  status: ProjectStatus;
  project: Project;
  membership: ProjectMember;
}

@Injectable()
export class ProjectAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: ProjectPolicyService,
  ) {}

  async context(projectId: string, userId: string): Promise<ProjectContext> {
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, deletedAt: null },
    });
    if (!project) throw new NotFoundException('Project not found');

    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      include: { user: { select: { isActive: true, deletedAt: true } } },
    });
    this.policy.assertMember(membership?.role);
    this.policy.assertActive(
      Boolean(membership?.user.isActive && membership.user.deletedAt === null),
    );

    return {
      projectId,
      userId,
      role: membership!.role,
      status: project.status,
      project,
      membership: membership!,
    };
  }

  async assertMember(projectId: string, userId: string): Promise<ProjectContext> {
    return this.context(projectId, userId);
  }

  async assertWritable(projectId: string, userId: string): Promise<ProjectContext> {
    const context = await this.context(projectId, userId);
    this.policy.assertWritable(context.status, context.role);
    return context;
  }

  async assertAssignee(projectId: string, assigneeId: string | null): Promise<void> {
    if (assigneeId === null) return;
    const assignee = await this.prisma.projectMember.findFirst({
      where: {
        projectId,
        userId: assigneeId,
        user: { isActive: true, deletedAt: null },
      },
      select: { id: true },
    });
    if (!assignee) {
      throw new UnprocessableEntityException('Assignee must be an active project member');
    }
  }

  async memberRole(projectId: string, userId: string): Promise<ProjectRole | null> {
    const membership = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { role: true },
    });
    return membership?.role ?? null;
  }

  async countOwners(projectId: string): Promise<number> {
    return this.prisma.projectMember.count({
      where: { projectId, role: ProjectRole.owner },
    });
  }
}
