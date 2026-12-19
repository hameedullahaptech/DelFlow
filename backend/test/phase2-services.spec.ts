import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ProjectRole, ProjectStatus, TaskPriority, TaskStatus } from '@prisma/client';
import type { ClockService } from '../src/common/services/clock.service';
import type { CorrelationContextService } from '../src/common/services/correlation-context.service';
import { Phase2AuditService } from '../src/common/services/phase2-audit.service';
import type { JsonLoggerService } from '../src/common/utils/json-logger.service';
import type { AppConfigService } from '../src/config/app-config.service';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import { DOMAIN_EVENTS } from '../src/events/domain-events';
import type { EventBusService } from '../src/events/event-bus.service';
import type { QueueRegistryService } from '../src/queues/queue-registry.service';
import { AttachmentsService } from '../src/modules/attachments/attachments.service';
import { AttachmentMimeService } from '../src/modules/attachments/attachment-mime.service';
import type { StorageService } from '../src/modules/attachments/storage.service';
import { CommentSanitizerService } from '../src/modules/comments/comment-sanitizer.service';
import { CommentsService } from '../src/modules/comments/comments.service';
import { ProjectAccessService } from '../src/modules/projects/project-access.service';
import { ProjectPolicyService } from '../src/modules/projects/project-policy.service';
import { ProjectsService } from '../src/modules/projects/projects.service';
import { TasksService } from '../src/modules/tasks/tasks.service';

const NOW = 1_800_000_000_000;
const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_ID = '33333333-3333-4333-8333-333333333333';
const TASK_ID = '44444444-4444-4444-8444-444444444444';
const COMMENT_ID = '55555555-5555-4555-8555-555555555555';
const ATTACHMENT_ID = '66666666-6666-4666-8666-666666666666';

function transaction(prisma: Record<string, unknown>) {
  return jest.fn(async (input: unknown) => {
    if (Array.isArray(input)) return Promise.all(input);
    const callback = input as (tx: Record<string, unknown>) => Promise<unknown>;
    return callback(prisma);
  });
}

function published(events: EventBusService, type: string): unknown[] {
  return (events.publishAsync as jest.Mock).mock.calls
    .map(([event]) => event)
    .filter((event: { type?: string }) => event?.type === type);
}

function commonDeps() {
  const clock = { now: () => NOW, date: () => new Date(NOW) } as unknown as ClockService;
  const audit = { record: jest.fn() } as unknown as Phase2AuditService;
  const correlation = {
    createId: jest.fn(() => 'request-1'),
    getId: jest.fn(() => 'request-1'),
    runWithId: jest.fn(async (_id: string, callback: () => Promise<unknown>) => callback()),
    toJobHeaders: jest.fn(() => ({ requestId: 'request-1' })),
  } as unknown as CorrelationContextService;
  const events = { publishAsync: jest.fn(async () => undefined) } as unknown as EventBusService;
  const logger = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  } as unknown as JsonLoggerService;
  return { clock, audit, correlation, events, logger };
}

function projectContext(
  role: ProjectRole = ProjectRole.owner,
  status: ProjectStatus = ProjectStatus.active,
) {
  return {
    projectId: PROJECT_ID,
    userId: USER_ID,
    role,
    status,
    project: { id: PROJECT_ID, name: 'Project', description: null, ownerId: USER_ID, status },
    membership: {},
  };
}

describe('ProjectsService', () => {
  function harness() {
    const prisma = {
      project: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: PROJECT_ID,
          name: data.name,
          description: data.description ?? null,
          status: ProjectStatus.active,
          ownerId: USER_ID,
          createdAt: new Date(NOW),
          updatedAt: new Date(NOW),
        })),
        findMany: jest.fn(async () => [
          {
            id: PROJECT_ID,
            name: 'Project',
            description: null,
            status: ProjectStatus.active,
            ownerId: USER_ID,
            createdAt: new Date(NOW),
            updatedAt: new Date(NOW),
            members: [{ role: ProjectRole.manager }],
          },
        ]),
        count: jest.fn(async () => 1),
        findFirst: jest.fn(async () => null),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: PROJECT_ID,
          name: data.name ?? 'Project',
          description: data.description ?? null,
          status: data.status ?? ProjectStatus.active,
          ownerId: USER_ID,
          createdAt: new Date(NOW),
          updatedAt: new Date(NOW),
        })),
      },
      projectMember: {
        findMany: jest.fn(async () => [{ userId: USER_ID }]),
        findUnique: jest.fn(async () => null),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'member-1',
          ...data,
          joinedAt: new Date(NOW),
        })),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'member-1',
          projectId: PROJECT_ID,
          userId: OTHER_ID,
          ...data,
          joinedAt: new Date(NOW),
        })),
        delete: jest.fn(async () => ({})),
        count: jest.fn(async () => 2),
      },
      user: {
        findFirst: jest.fn(async () => ({
          id: OTHER_ID,
          email: 'other@example.com',
          firstName: 'Other',
          lastName: 'User',
        })),
      },
      task: {
        findMany: jest.fn(async () => [{ id: TASK_ID }]),
        updateMany: jest.fn(async () => ({})),
      },
      taskComment: { updateMany: jest.fn(async () => ({})) },
      taskAttachment: { updateMany: jest.fn(async () => ({})) },
      $transaction: jest.fn(),
    };
    (prisma as { $transaction: unknown }).$transaction = transaction(prisma);
    const access = {
      context: jest.fn(async () => projectContext()),
      assertWritable: jest.fn(async () => projectContext()),
    } as unknown as ProjectAccessService;
    const { clock, audit, correlation, events } = commonDeps();
    const policy = new ProjectPolicyService();
    return {
      service: new ProjectsService(
        prisma as unknown as PrismaService,
        access,
        policy,
        clock,
        audit,
        correlation,
        events,
      ),
      prisma,
      access,
      audit,
    };
  }

  it('creates a project and owner membership', async () => {
    const h = harness();
    const result = await h.service.create({ name: '  Alpha  ', description: '  Notes ' }, USER_ID);
    expect(result.viewerRole).toBe(ProjectRole.owner);
    expect(h.prisma.project.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: 'Alpha',
        description: 'Notes',
        ownerId: USER_ID,
        members: { create: { userId: USER_ID, role: ProjectRole.owner } },
      }),
    });
    expect(h.audit.record).toHaveBeenCalledWith('project.created', expect.any(Object));
  });

  it('lists only member projects with the viewer role', async () => {
    const h = harness();
    const result = await h.service.list(USER_ID, { page: 2, pageSize: 5 } as never);
    expect(result.items[0].viewerRole).toBe(ProjectRole.manager);
    expect(result.meta).toEqual({ total: 1, page: 2, pageSize: 5 });
    expect(h.prisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ members: { some: { userId: USER_ID } } }),
      }),
    );
  });

  it('returns project detail from the access context', async () => {
    const h = harness();
    (h.access.context as jest.Mock).mockResolvedValueOnce(projectContext(ProjectRole.viewer));
    const result = await h.service.findById(PROJECT_ID, USER_ID);
    expect(result.viewerRole).toBe(ProjectRole.viewer);
  });

  it('updates changed fields and skips no-op updates', async () => {
    const h = harness();
    const result = await h.service.update(
      PROJECT_ID,
      { name: ' Renamed ', status: ProjectStatus.archived },
      USER_ID,
    );
    expect(result.name).toBe('Renamed');
    expect(h.audit.record).toHaveBeenCalledWith('project.updated', expect.any(Object));
    await expect(h.service.update(PROJECT_ID, {}, USER_ID)).resolves.toMatchObject({
      viewerRole: ProjectRole.owner,
    });
  });

  it('soft-deletes a project and its related task records', async () => {
    const h = harness();
    await h.service.softDelete(PROJECT_ID, USER_ID);
    expect(h.prisma.project.update).toHaveBeenCalled();
    expect(h.prisma.task.updateMany).toHaveBeenCalled();
    expect(h.prisma.taskComment.updateMany).toHaveBeenCalled();
    expect(h.prisma.taskAttachment.updateMany).toHaveBeenCalled();
  });

  it('adds members and rejects duplicates or inactive users', async () => {
    const h = harness();
    await expect(
      h.service.addMember(PROJECT_ID, { userId: OTHER_ID, role: ProjectRole.contributor }, USER_ID),
    ).resolves.toMatchObject({ email: 'other@example.com' });
    (h.prisma.projectMember.findUnique as jest.Mock).mockResolvedValueOnce({ id: 'existing' });
    await expect(
      h.service.addMember(PROJECT_ID, { userId: OTHER_ID, role: ProjectRole.viewer }, USER_ID),
    ).rejects.toThrow(ConflictException);
    (h.prisma.user.findFirst as jest.Mock).mockResolvedValueOnce(null);
    await expect(
      h.service.addMember(PROJECT_ID, { userId: OTHER_ID, role: ProjectRole.viewer }, USER_ID),
    ).rejects.toThrow(NotFoundException);
  });

  it('removes members, unassigns tasks and protects the final owner', async () => {
    const h = harness();
    (h.prisma.projectMember.findUnique as jest.Mock).mockResolvedValue({
      id: 'member-1',
      role: ProjectRole.contributor,
    });
    await h.service.removeMember(PROJECT_ID, OTHER_ID, USER_ID);
    expect(h.prisma.task.updateMany).toHaveBeenCalledWith({
      where: { projectId: PROJECT_ID, assigneeId: OTHER_ID },
      data: { assigneeId: null },
    });
    (h.prisma.projectMember.findUnique as jest.Mock).mockResolvedValue({
      id: 'member-1',
      role: ProjectRole.owner,
    });
    (h.prisma.projectMember.count as jest.Mock).mockResolvedValueOnce(0);
    await expect(h.service.removeMember(PROJECT_ID, OTHER_ID, USER_ID)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('changes member roles and protects the final owner', async () => {
    const h = harness();
    (h.prisma.projectMember.findUnique as jest.Mock).mockResolvedValue({
      id: 'member-1',
      role: ProjectRole.viewer,
      user: { email: 'other@example.com', firstName: 'Other', lastName: 'User' },
    });
    await expect(
      h.service.changeMemberRole(PROJECT_ID, OTHER_ID, ProjectRole.manager, USER_ID),
    ).resolves.toMatchObject({ role: ProjectRole.manager });
    (h.prisma.projectMember.findUnique as jest.Mock).mockResolvedValue({
      id: 'member-1',
      role: ProjectRole.owner,
      user: { email: 'other@example.com', firstName: 'Other', lastName: 'User' },
    });
    (h.prisma.projectMember.count as jest.Mock).mockResolvedValueOnce(0);
    await expect(
      h.service.changeMemberRole(PROJECT_ID, OTHER_ID, ProjectRole.viewer, USER_ID),
    ).rejects.toThrow(ForbiddenException);
  });

  it('handles optional descriptions, empty names and filtered list defaults', async () => {
    const h = harness();
    await expect(h.service.create({ name: 'Alpha' }, USER_ID)).resolves.toMatchObject({
      description: null,
    });
    await expect(
      h.service.update(PROJECT_ID, { description: '  ' }, USER_ID),
    ).resolves.toMatchObject({
      description: null,
    });
    await expect(h.service.update(PROJECT_ID, { name: '  ' }, USER_ID)).rejects.toThrow(
      BadRequestException,
    );
    (h.prisma.project.findMany as jest.Mock).mockResolvedValueOnce([]);
    const result = await h.service.list(USER_ID, {
      status: ProjectStatus.active,
      search: 'Alpha',
    } as never);
    expect(result.meta).toEqual({ total: 1, page: 1, pageSize: 20 });
    expect(h.prisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: ProjectStatus.active,
          OR: expect.any(Array),
        }),
      }),
    );
  });

  it('lists members and rejects manager escalation to owner', async () => {
    const h = harness();
    (h.prisma.projectMember.findMany as jest.Mock).mockResolvedValueOnce([
      {
        id: 'member-1',
        projectId: PROJECT_ID,
        userId: OTHER_ID,
        role: ProjectRole.viewer,
        joinedAt: new Date(NOW),
        user: { email: 'other@example.com', firstName: 'Other', lastName: 'User' },
      },
    ]);
    await expect(h.service.listMembers(PROJECT_ID, USER_ID)).resolves.toMatchObject([
      { email: 'other@example.com', role: ProjectRole.viewer },
    ]);
    (h.access.assertWritable as jest.Mock).mockResolvedValueOnce(
      projectContext(ProjectRole.manager),
    );
    await expect(
      h.service.addMember(PROJECT_ID, { userId: OTHER_ID, role: ProjectRole.owner }, USER_ID),
    ).rejects.toThrow(ForbiddenException);
  });

  it('handles missing membership targets and projects without tasks', async () => {
    const h = harness();
    (h.prisma.projectMember.findUnique as jest.Mock).mockResolvedValueOnce(null);
    await expect(h.service.removeMember(PROJECT_ID, OTHER_ID, USER_ID)).rejects.toThrow(
      NotFoundException,
    );
    (h.prisma.projectMember.findUnique as jest.Mock).mockResolvedValueOnce(null);
    await expect(
      h.service.changeMemberRole(PROJECT_ID, OTHER_ID, ProjectRole.viewer, USER_ID),
    ).rejects.toThrow(NotFoundException);
    (h.prisma.projectMember.findUnique as jest.Mock).mockResolvedValue({
      id: 'member-1',
      role: ProjectRole.owner,
    });
    await expect(h.service.removeMember(PROJECT_ID, OTHER_ID, USER_ID)).resolves.toBeUndefined();

    const empty = harness();
    (empty.prisma.task.findMany as jest.Mock).mockResolvedValueOnce([]);
    await empty.service.softDelete(PROJECT_ID, USER_ID);
    expect(empty.prisma.taskComment.updateMany).not.toHaveBeenCalled();
    expect(empty.prisma.taskAttachment.updateMany).not.toHaveBeenCalled();
  });
});

describe('TasksService', () => {
  function harness() {
    const task = {
      id: TASK_ID,
      projectId: PROJECT_ID,
      title: 'Task',
      description: null,
      status: TaskStatus.todo,
      priority: TaskPriority.medium,
      assigneeId: null,
      createdBy: USER_ID,
      dueDate: null,
      completedAt: null,
      createdAt: new Date(NOW),
      updatedAt: new Date(NOW),
    };
    const prisma = {
      task: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          ...task,
          ...data,
        })),
        findFirst: jest.fn(async () => task),
        findMany: jest.fn(async () => [task]),
        count: jest.fn(async () => 1),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          ...task,
          ...data,
        })),
      },
      taskComment: { updateMany: jest.fn(async () => ({})) },
      taskAttachment: { updateMany: jest.fn(async () => ({})) },
      user: {
        findFirst: jest.fn(async () => ({
          email: 'other@example.com',
          firstName: 'Other',
          lastName: 'User',
        })),
        findUnique: jest.fn(async () => ({ firstName: 'Project', lastName: 'Owner' })),
      },
      project: { findUnique: jest.fn(async () => ({ name: 'Project' })) },
      $transaction: jest.fn(),
    };
    (prisma as { $transaction: unknown }).$transaction = transaction(prisma);
    const access = {
      context: jest.fn(async () => projectContext()),
      assertWritable: jest.fn(async () => projectContext()),
      assertAssignee: jest.fn(async () => undefined),
      memberRole: jest.fn(async () => ProjectRole.contributor),
    } as unknown as ProjectAccessService;
    const { clock, audit, correlation, events, logger } = commonDeps();
    const service = new TasksService(
      prisma as unknown as PrismaService,
      access,
      new ProjectPolicyService(),
      clock,
      audit,
      correlation,
      events,
    );
    return { service, prisma, access, audit, correlation, events, logger, task };
  }

  it('creates tasks with defaults, completion stamp and assignee notification', async () => {
    const h = harness();
    const result = await h.service.create(
      PROJECT_ID,
      { title: ' New task ', status: TaskStatus.done, assigneeId: OTHER_ID },
      USER_ID,
    );
    expect(result.title).toBe('New task');
    expect(result.completedAt).toEqual(new Date(NOW));
    expect(published(h.events, DOMAIN_EVENTS.TASK_CREATED)).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({ assigneeId: OTHER_ID, taskTitle: 'New task' }),
      }),
    ]);
    expect(h.audit.record).toHaveBeenCalledWith('task.created', expect.any(Object));
  });

  it('rejects invalid due dates and past dates on creation', async () => {
    const h = harness();
    await expect(
      h.service.create(PROJECT_ID, { title: 'A', dueDate: 'not-date' }, USER_ID),
    ).rejects.toThrow(BadRequestException);
    await expect(
      h.service.create(PROJECT_ID, { title: 'A', dueDate: '2000-01-01' }, USER_ID),
    ).rejects.toThrow(BadRequestException);
  });

  it('lists tasks with filters and returns empty for non-member assignees', async () => {
    const h = harness();
    const result = await h.service.list(PROJECT_ID, USER_ID, {
      page: 1,
      pageSize: 10,
      status: TaskStatus.todo,
      sort: 'dueDate',
      order: 'asc',
    } as never);
    expect(result.meta.total).toBe(1);
    expect(h.prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ projectId: PROJECT_ID }) }),
    );
    (h.access.memberRole as jest.Mock).mockResolvedValueOnce(null);
    await expect(
      h.service.list(PROJECT_ID, USER_ID, { assigneeId: OTHER_ID } as never),
    ).resolves.toEqual({ items: [], meta: { total: 0, page: 1, pageSize: 20 } });
  });

  it('updates status, priority, assignee and due date with audit records', async () => {
    const h = harness();
    const result = await h.service.update(
      TASK_ID,
      {
        status: TaskStatus.done,
        priority: TaskPriority.urgent,
        assigneeId: OTHER_ID,
        dueDate: '2030-01-01',
        title: 'Task',
        description: 'Details',
      },
      USER_ID,
    );
    expect(result.status).toBe(TaskStatus.done);
    expect(h.audit.record).toHaveBeenCalledWith('task.updated', expect.any(Object));
    expect(published(h.events, DOMAIN_EVENTS.TASK_STATUS_CHANGED)).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({ status: TaskStatus.done, previousStatus: 'todo' }),
      }),
    ]);
  });

  it('returns unchanged tasks without auditing and delegates status/priority helpers', async () => {
    const h = harness();
    await expect(h.service.update(TASK_ID, { title: 'Task' }, USER_ID)).resolves.toMatchObject({
      title: 'Task',
    });
    expect(h.prisma.task.update).not.toHaveBeenCalled();
    await h.service.updateStatus(TASK_ID, TaskStatus.in_progress, USER_ID);
    await h.service.updatePriority(TASK_ID, TaskPriority.high, USER_ID);
    expect(h.prisma.task.update).toHaveBeenCalledTimes(2);
  });

  it('soft-deletes tasks and related records', async () => {
    const h = harness();
    await h.service.softDelete(TASK_ID, USER_ID);
    expect(h.prisma.task.update).toHaveBeenCalledWith({
      where: { id: TASK_ID },
      data: { deletedAt: new Date(NOW) },
    });
    expect(h.prisma.taskComment.updateMany).toHaveBeenCalled();
    expect(h.prisma.taskAttachment.updateMany).toHaveBeenCalled();
  });

  it('publishes task-created events with request correlation', async () => {
    const h = harness();
    await expect(
      h.service.create(PROJECT_ID, { title: 'Task', assigneeId: OTHER_ID }, USER_ID),
    ).resolves.toMatchObject({ title: 'Task' });
    expect(published(h.events, DOMAIN_EVENTS.TASK_CREATED)[0]).toMatchObject({
      correlationId: 'request-1',
    });
  });

  it('reads tasks through member helpers and rejects guessed IDs', async () => {
    const h = harness();
    await expect(h.service.findById(TASK_ID, USER_ID)).resolves.toMatchObject({ id: TASK_ID });
    await expect(h.service.resolveForMember(TASK_ID, USER_ID)).resolves.toMatchObject({
      task: { id: TASK_ID },
    });
    (h.prisma.task.findFirst as jest.Mock).mockResolvedValueOnce(null);
    await expect(h.service.findById(TASK_ID, USER_ID)).rejects.toThrow(NotFoundException);
  });

  it('handles unchanged dates, cleared assignees and self-assignment', async () => {
    const h = harness();
    await expect(h.service.update(TASK_ID, { dueDate: null }, USER_ID)).resolves.toMatchObject({
      id: TASK_ID,
    });
    expect(h.prisma.task.update).not.toHaveBeenCalled();

    (h.prisma.task.findFirst as jest.Mock).mockResolvedValueOnce({
      ...h.task,
      dueDate: new Date('2030-01-01T00:00:00.000Z'),
      assigneeId: OTHER_ID,
    });
    await expect(
      h.service.update(TASK_ID, { dueDate: '2030-01-01', assigneeId: null }, USER_ID),
    ).resolves.toMatchObject({ assigneeId: null });
    expect(h.access.assertAssignee).toHaveBeenCalledWith(PROJECT_ID, null);
    expect(published(h.events, DOMAIN_EVENTS.TASK_ASSIGNED)).toHaveLength(0);

    await expect(
      h.service.create(PROJECT_ID, { title: 'Self', assigneeId: USER_ID }, USER_ID),
    ).resolves.toMatchObject({ title: 'Self' });
    expect(published(h.events, DOMAIN_EVENTS.TASK_CREATED)).toHaveLength(1);
    expect(published(h.events, DOMAIN_EVENTS.TASK_ASSIGNED)).toHaveLength(0);
  });

  it('rejects malformed dates and empty update titles', async () => {
    const h = harness();
    await expect(
      h.service.create(PROJECT_ID, { title: 'A', dueDate: '2030-13-99' }, USER_ID),
    ).rejects.toThrow(BadRequestException);
    await expect(h.service.update(TASK_ID, { title: '  ' }, USER_ID)).rejects.toThrow(
      BadRequestException,
    );
  });
});

describe('CommentsService', () => {
  function harness() {
    const created = {
      id: COMMENT_ID,
      taskId: TASK_ID,
      authorId: USER_ID,
      content: '',
      createdAt: new Date(NOW),
      updatedAt: new Date(NOW),
    };
    const prisma = {
      taskComment: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          ...created,
          ...data,
        })),
        findFirst: jest.fn(async () => ({
          ...created,
          content: 'Hello',
          createdAt: new Date(NOW),
        })),
        findMany: jest.fn(async () => [{ ...created, content: 'Hello' }]),
        count: jest.fn(async () => 1),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          ...created,
          ...data,
        })),
      },
      task: {
        findFirst: jest.fn(async () => ({ id: TASK_ID, projectId: PROJECT_ID, title: 'Task' })),
      },
      projectMember: {
        findMany: jest.fn(async () => [{ userId: OTHER_ID }]),
      },
      user: {
        findUnique: jest.fn(async () => ({ firstName: 'Comment', lastName: 'Author' })),
        findFirst: jest.fn(async () => ({
          email: 'other@example.com',
          firstName: 'Other',
          lastName: 'User',
        })),
      },
      project: { findUnique: jest.fn(async () => ({ name: 'Project' })) },
      $transaction: jest.fn(),
    };
    (prisma as { $transaction: unknown }).$transaction = transaction(prisma);
    const access = {
      context: jest.fn(async () => projectContext()),
    } as unknown as ProjectAccessService;
    const { clock, audit, correlation, events, logger } = commonDeps();
    const service = new CommentsService(
      prisma as unknown as PrismaService,
      access,
      new ProjectPolicyService(),
      new CommentSanitizerService(),
      clock,
      audit,
      correlation,
      events,
    );
    return { service, prisma, access, correlation, events, logger, audit };
  }

  it('creates sanitized comments and queues only valid mentions', async () => {
    const h = harness();
    const mention = `@[Other User](${OTHER_ID})`;
    const stranger = `33333333-3333-4333-8333-333333333334`;
    const result = await h.service.create(
      TASK_ID,
      { content: `**Hello** ${mention} @[Stranger](${stranger})` },
      USER_ID,
    );
    expect(result.content).toContain('<strong>Hello</strong>');
    expect(result.mentionUserIds).toEqual([OTHER_ID]);
    expect(published(h.events, DOMAIN_EVENTS.COMMENT_CREATED)).toEqual([
      expect.objectContaining({
        payload: expect.objectContaining({ mentionUserIds: [OTHER_ID] }),
      }),
    ]);
  });

  it('lists comments with pagination', async () => {
    const h = harness();
    const result = await h.service.list(TASK_ID, USER_ID, { page: 1, pageSize: 50 } as never);
    expect(result.meta).toEqual({ total: 1, page: 1, pageSize: 50 });
  });

  it('edits own comments within 15 minutes and rejects expired windows', async () => {
    const h = harness();
    await expect(
      h.service.update(COMMENT_ID, { content: 'Edited' }, USER_ID),
    ).resolves.toMatchObject({
      authorId: USER_ID,
    });
    (h.prisma.taskComment.findFirst as jest.Mock).mockResolvedValueOnce({
      id: COMMENT_ID,
      taskId: TASK_ID,
      authorId: USER_ID,
      content: 'Old',
      createdAt: new Date(NOW - 16 * 60 * 1000),
      updatedAt: new Date(NOW - 16 * 60 * 1000),
    });
    await expect(h.service.update(COMMENT_ID, { content: 'Too late' }, USER_ID)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('deletes own comments in-window and allows owner deletion', async () => {
    const h = harness();
    await expect(h.service.softDelete(COMMENT_ID, USER_ID)).resolves.toBeUndefined();
    await expect(h.service.softDelete(COMMENT_ID, USER_ID)).resolves.toBeUndefined();
    (h.access.context as jest.Mock).mockResolvedValueOnce(projectContext(ProjectRole.viewer));
    (h.prisma.taskComment.findFirst as jest.Mock).mockResolvedValueOnce({
      id: COMMENT_ID,
      taskId: TASK_ID,
      authorId: OTHER_ID,
      content: 'Old',
      createdAt: new Date(NOW - 60 * 60 * 1000),
      updatedAt: new Date(NOW - 60 * 60 * 1000),
    });
    await expect(h.service.softDelete(COMMENT_ID, USER_ID)).rejects.toThrow(ForbiddenException);
  });

  it('rejects empty and oversized comments', async () => {
    const h = harness();
    await expect(h.service.create(TASK_ID, { content: '   ' }, USER_ID)).rejects.toThrow(
      BadRequestException,
    );
    await expect(h.service.create(TASK_ID, { content: 'x'.repeat(5001) }, USER_ID)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('uses default pagination and emits only sanitized mention metadata', async () => {
    const h = harness();
    const result = await h.service.list(TASK_ID, USER_ID, {} as never);
    expect(result.meta).toEqual({ total: 1, page: 1, pageSize: 50 });
    await expect(
      h.service.create(TASK_ID, { content: 'Plain comment' }, USER_ID),
    ).resolves.toMatchObject({
      authorId: USER_ID,
    });
    expect(published(h.events, DOMAIN_EVENTS.COMMENT_CREATED)[0]).toMatchObject({
      payload: expect.objectContaining({ mentionUserIds: [] }),
    });

    const missingProject = harness();
    (missingProject.prisma.project.findUnique as jest.Mock).mockResolvedValueOnce(null);
    await missingProject.service.create(TASK_ID, { content: `@[Other](${OTHER_ID})` }, USER_ID);
    expect(published(missingProject.events, DOMAIN_EVENTS.COMMENT_CREATED)[0]).toMatchObject({
      payload: expect.objectContaining({ mentionUserIds: [OTHER_ID] }),
    });
  });

  it('uses a fallback actor name when the author record is unavailable', async () => {
    const h = harness();
    (h.prisma.user.findUnique as jest.Mock).mockResolvedValueOnce(null);
    (h.prisma.user.findFirst as jest.Mock).mockResolvedValueOnce(null);
    await expect(
      h.service.create(TASK_ID, { content: `@[Other](${OTHER_ID})` }, USER_ID),
    ).resolves.toMatchObject({ authorId: USER_ID });
    expect(published(h.events, DOMAIN_EVENTS.COMMENT_CREATED)[0]).toMatchObject({
      payload: expect.objectContaining({ actorName: 'A teammate', mentionUserIds: [OTHER_ID] }),
    });
  });

  it('emits comment events with request correlation', async () => {
    const h = harness();
    await expect(h.service.create(TASK_ID, { content: `Hello` }, USER_ID)).resolves.toMatchObject({
      authorId: USER_ID,
    });
    expect(published(h.events, DOMAIN_EVENTS.COMMENT_CREATED)[0]).toMatchObject({
      correlationId: 'request-1',
    });
  });

  it('rejects future-dated comments and guessed task or comment IDs', async () => {
    const h = harness();
    (h.prisma.taskComment.findFirst as jest.Mock).mockResolvedValueOnce({
      id: COMMENT_ID,
      taskId: TASK_ID,
      authorId: USER_ID,
      content: 'Old',
      createdAt: new Date(NOW + 60_000),
      updatedAt: new Date(NOW + 60_000),
    });
    await expect(h.service.update(COMMENT_ID, { content: 'Too early' }, USER_ID)).rejects.toThrow(
      ForbiddenException,
    );

    const missingTask = harness();
    (missingTask.prisma.task.findFirst as jest.Mock).mockResolvedValueOnce(null);
    await expect(
      missingTask.service.create(TASK_ID, { content: 'Hello' }, USER_ID),
    ).rejects.toThrow(NotFoundException);
    const missingComment = harness();
    (missingComment.prisma.taskComment.findFirst as jest.Mock).mockResolvedValueOnce(null);
    await expect(
      missingComment.service.update(COMMENT_ID, { content: 'Hello' }, USER_ID),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('AttachmentsService', () => {
  function harness(
    options: { signedUrl?: string | null; queueFails?: boolean; queueFailure?: unknown } = {},
  ) {
    const attachment = {
      id: ATTACHMENT_ID,
      taskId: TASK_ID,
      uploadedBy: USER_ID,
      fileName: 'notes.pdf',
      fileKey: 'object-key.pdf',
      mimeType: 'application/pdf',
      sizeBytes: BigInt(4),
      createdAt: new Date(NOW),
      deletedAt: null,
    };
    const prisma = {
      task: { findFirst: jest.fn(async () => ({ id: TASK_ID, projectId: PROJECT_ID })) },
      taskAttachment: {
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          ...attachment,
          ...data,
        })),
        findFirst: jest.fn(async () => attachment),
        findMany: jest.fn(async () => [attachment]),
        count: jest.fn(async () => 1),
        update: jest.fn(async () => ({})),
      },
      $transaction: jest.fn(),
    };
    (prisma as { $transaction: unknown }).$transaction = transaction(prisma);
    const storage = {
      put: jest.fn(async () => undefined),
      read: jest.fn(async () => Buffer.from('%PDF-1.7')),
      delete: jest.fn(async () => undefined),
      generateKey: jest.fn(() => 'generated.pdf'),
      createDownloadToken: jest.fn(() => 'token'),
      verifyDownloadToken: jest.fn(() => true),
      signedUrl: jest.fn(async () => options.signedUrl ?? null),
    } as unknown as StorageService;
    const add = jest.fn(async () => undefined);
    if (options.queueFails) add.mockRejectedValueOnce(new Error('queue down'));
    if (options.queueFailure !== undefined) add.mockRejectedValueOnce(options.queueFailure);
    const queues = { get: jest.fn(() => ({ add })) } as unknown as QueueRegistryService;
    const config = {
      storage: { signedUrlTtlSeconds: 300, cleanupDelayHours: 24 },
    } as unknown as AppConfigService;
    const { clock, audit, correlation, events, logger } = commonDeps();
    const access = {
      context: jest.fn(async () => projectContext()),
    } as unknown as ProjectAccessService;
    const service = new AttachmentsService(
      prisma as unknown as PrismaService,
      access,
      new ProjectPolicyService(),
      new AttachmentMimeService(),
      storage,
      queues,
      config,
      clock,
      audit,
      correlation,
      events,
      logger,
    );
    return { service, prisma, storage, queues, audit, logger, access };
  }

  const files = () => [
    {
      originalname: '..\\notes.pdf',
      buffer: Buffer.from('%PDF-1.7'),
      size: 8,
      mimetype: 'text/plain',
    },
  ];

  it('uploads files with detected MIME, generated keys and metadata-only persistence', async () => {
    const h = harness();
    const result = await h.service.upload(TASK_ID, files(), USER_ID);
    expect(result[0]).toMatchObject({
      fileName: 'notes.pdf',
      mimeType: 'application/pdf',
      sizeBytes: '8',
    });
    expect(h.storage.put).toHaveBeenCalledWith('generated.pdf', expect.any(Buffer));
    expect(h.prisma.taskAttachment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ fileKey: 'generated.pdf', sizeBytes: BigInt(8) }),
    });
    expect(h.audit.record).toHaveBeenCalledWith('attachment.uploaded', expect.any(Object));
  });

  it('cleans stored objects when metadata persistence fails', async () => {
    const h = harness();
    (h.prisma.taskAttachment.create as jest.Mock).mockRejectedValueOnce(new Error('db down'));
    await expect(h.service.upload(TASK_ID, files(), USER_ID)).rejects.toThrow('db down');
    expect(h.storage.delete).toHaveBeenCalledWith('generated.pdf');
  });

  it('rejects empty uploads, too many files, size mismatch and disallowed content', async () => {
    const h = harness();
    const file = files()[0];
    await expect(h.service.upload(TASK_ID, [], USER_ID)).rejects.toThrow(BadRequestException);
    await expect(
      h.service.upload(
        TASK_ID,
        Array.from({ length: 11 }, () => file),
        USER_ID,
      ),
    ).rejects.toThrow(BadRequestException);
    await expect(h.service.upload(TASK_ID, [{ ...files()[0], size: 7 }], USER_ID)).rejects.toThrow(
      BadRequestException,
    );
    await expect(
      h.service.upload(
        TASK_ID,
        [{ ...files()[0], buffer: Buffer.from('MZmalware'), size: 9 }],
        USER_ID,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('lists attachments and returns local or presigned download URLs', async () => {
    const local = harness();
    const result = await local.service.list(TASK_ID, USER_ID, { page: 1, pageSize: 50 } as never);
    expect(result.meta.total).toBe(1);
    const download = await local.service.download(ATTACHMENT_ID, USER_ID);
    expect(download.downloadUrl).toContain(`/api/attachments/${ATTACHMENT_ID}/content?token=token`);

    const s3 = harness({ signedUrl: 'https://s3.example.test/signed' });
    await expect(s3.service.download(ATTACHMENT_ID, USER_ID)).resolves.toMatchObject({
      downloadUrl: 'https://s3.example.test/signed',
    });
  });

  it('streams attachment content only when the download token is valid', async () => {
    const h = harness();
    await expect(h.service.content(ATTACHMENT_ID, USER_ID, 'token')).resolves.toMatchObject({
      fileName: 'notes.pdf',
      mimeType: 'application/pdf',
    });
    (h.storage.verifyDownloadToken as jest.Mock).mockReturnValueOnce(false);
    await expect(h.service.content(ATTACHMENT_ID, USER_ID, 'bad')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('soft-deletes attachments, schedules cleanup and logs queue failures', async () => {
    const h = harness();
    await h.service.softDelete(ATTACHMENT_ID, USER_ID);
    expect(h.prisma.taskAttachment.update).toHaveBeenCalled();
    expect(h.queues.get).toHaveBeenCalled();
    const failed = harness({ queueFails: true });
    await failed.service.softDelete(ATTACHMENT_ID, USER_ID);
    expect(failed.logger.warn).toHaveBeenCalled();
  });

  it('delegates idempotent object cleanup', async () => {
    const h = harness();
    await h.service.cleanupObject('object-key.pdf');
    expect(h.storage.delete).toHaveBeenCalledWith('object-key.pdf');
  });

  it('handles missing filenames, empty buffers and unsuccessful cleanup', async () => {
    const h = harness();
    await expect(
      h.service.upload(
        TASK_ID,
        [{ originalname: undefined, buffer: Buffer.from('%PDF-1.7'), size: 8 } as never],
        USER_ID,
      ),
    ).resolves.toMatchObject({ 0: { fileName: 'attachment' } });
    await expect(
      h.service.upload(
        TASK_ID,
        [{ ...files()[0], originalname: '...', buffer: Buffer.from('%PDF-1.7'), size: 8 }],
        USER_ID,
      ),
    ).resolves.toMatchObject({ 0: { fileName: 'attachment' } });
    await expect(
      h.service.upload(TASK_ID, [{ ...files()[0], buffer: Buffer.alloc(0), size: 0 }], USER_ID),
    ).rejects.toThrow(BadRequestException);
    await expect(
      h.service.upload(
        TASK_ID,
        [{ ...files()[0], buffer: 'not-a-buffer' as unknown as Buffer }],
        USER_ID,
      ),
    ).rejects.toThrow(BadRequestException);

    const failedCleanup = harness();
    (failedCleanup.storage.delete as jest.Mock).mockRejectedValueOnce(new Error('disk down'));
    (failedCleanup.prisma.taskAttachment.create as jest.Mock).mockRejectedValueOnce(
      new Error('db down'),
    );
    await expect(failedCleanup.service.upload(TASK_ID, files(), USER_ID)).rejects.toThrow(
      'db down',
    );
    expect(failedCleanup.logger.warn).toHaveBeenCalled();
  });

  it('logs non-Error cleanup queue failures with a zero delay floor', async () => {
    const previous = process.env.ATTACHMENT_CLEANUP_DELAY_HOURS;
    process.env.ATTACHMENT_CLEANUP_DELAY_HOURS = '-4';
    try {
      const h = harness({ queueFailure: 'queue down' });
      await h.service.softDelete(ATTACHMENT_ID, USER_ID);
      expect(h.queues.get).toHaveBeenCalled();
      expect(h.logger.warn).toHaveBeenCalledWith(
        expect.stringContaining('unknown error'),
        expect.any(String),
      );
      expect(h.prisma.taskAttachment.update).toHaveBeenCalled();
    } finally {
      if (previous === undefined) delete process.env.ATTACHMENT_CLEANUP_DELAY_HOURS;
      else process.env.ATTACHMENT_CLEANUP_DELAY_HOURS = previous;
    }
  });

  it('rejects content and downloads for missing tasks or attachments', async () => {
    const h = harness();
    (h.prisma.taskAttachment.findFirst as jest.Mock).mockResolvedValueOnce(null);
    await expect(h.service.download(ATTACHMENT_ID, USER_ID)).rejects.toThrow(NotFoundException);
    (h.prisma.task.findFirst as jest.Mock).mockResolvedValueOnce(null);
    await expect(h.service.content(ATTACHMENT_ID, USER_ID, 'token')).rejects.toThrow(
      NotFoundException,
    );
  });
});
