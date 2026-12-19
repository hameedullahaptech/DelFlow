import 'reflect-metadata';
import { hashSync } from 'bcryptjs';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { TaskPriority, TaskStatus } from '@prisma/client';
import request from 'supertest';
import { configureApplication } from '../../src/app.setup';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma/prisma.service';
import { MEMBER_ROLE, SUPER_ADMIN_ROLE } from '../../src/modules/permissions/permission.catalog';
import { seedPermissionsAndRoles } from '../../src/modules/permissions/permission.seed';
import { RedisService } from '../../src/modules/redis/redis.service';
import { ReportsService } from '../../src/modules/reports/reports.service';
import { SearchService } from '../../src/modules/search/search.service';
import { ALL_QUEUE_NAMES } from '../../src/queues/queue.constants';
import { QueueRegistryService } from '../../src/queues/queue-registry.service';

export const PHASE4_PASSWORD = 'Phase4Pass1!';
export const PHASE4_USERS = {
  admin: 'admin@phase4.test',
  member: 'member@phase4.test',
  outsider: 'outsider@phase4.test',
} as const;

export interface Envelope<T> {
  statusCode: number;
  data: T;
  requestId: string;
  timestamp: string;
}

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: string;
}

export function unwrap<T>(response: request.Response): T {
  return (response.body as Envelope<T>).data;
}

export class Phase4Harness {
  private constructor(
    private readonly moduleRef: TestingModule,
    readonly app: INestApplication,
    readonly prisma: PrismaService,
    readonly redis: RedisService,
    readonly queues: QueueRegistryService,
    readonly reports: ReportsService,
    readonly search: SearchService,
  ) {}

  static async create(): Promise<Phase4Harness> {
    process.env.BCRYPT_ROUNDS = '4';
    process.env.ENABLE_DEV_MAIL_INBOX = 'true';
    process.env.STORAGE_LOCAL_PATH = './test-storage/phase4-e2e';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = moduleRef.createNestApplication();
    configureApplication(app);
    await app.init();
    return new Phase4Harness(
      moduleRef,
      app,
      moduleRef.get(PrismaService),
      moduleRef.get(RedisService),
      moduleRef.get(QueueRegistryService),
      moduleRef.get(ReportsService),
      moduleRef.get(SearchService),
    );
  }

  get http(): ReturnType<typeof request> {
    return request(this.app.getHttpServer());
  }

  async reset(): Promise<void> {
    await this.redis.connection.flushdb();
    for (const name of ALL_QUEUE_NAMES) await this.queues.get(name).drain(true);

    await this.prisma.reportExport.deleteMany();
    await this.prisma.bullMQJobRecord.deleteMany();
    await this.prisma.setting.deleteMany();
    await this.prisma.notification.deleteMany();
    await this.prisma.auditLog.deleteMany();
    await this.prisma.taskComment.deleteMany();
    await this.prisma.taskAttachment.deleteMany();
    await this.prisma.task.deleteMany();
    await this.prisma.projectMember.deleteMany();
    await this.prisma.project.deleteMany();
    await this.prisma.passwordResetToken.deleteMany();
    await this.prisma.refreshToken.deleteMany();
    await this.prisma.userRole.deleteMany();
    await this.prisma.rolePermission.deleteMany();
    await this.prisma.user.deleteMany();
    await this.prisma.permission.deleteMany();
    await this.prisma.role.deleteMany();
    await seedPermissionsAndRoles(this.prisma);

    const adminRole = await this.prisma.role.findUniqueOrThrow({
      where: { name: SUPER_ADMIN_ROLE },
    });
    const memberRole = await this.prisma.role.findUniqueOrThrow({ where: { name: MEMBER_ROLE } });
    const ids: Record<string, string> = {};
    for (const [key, email] of Object.entries(PHASE4_USERS)) {
      const role = key === 'admin' ? adminRole : memberRole;
      const user = await this.prisma.user.create({
        data: {
          email,
          passwordHash: hashSync(PHASE4_PASSWORD, 4),
          firstName: key,
          lastName: 'Tester',
          timezone: 'UTC',
          isActive: true,
          roles: { create: { roleId: role.id } },
        },
      });
      ids[key] = user.id;
    }

    const project = await this.prisma.project.create({
      data: {
        name: 'Phase4token Login Rewrite',
        description: 'phase4token project for insight verification',
        ownerId: ids.member!,
        members: {
          create: [
            { userId: ids.member!, role: 'owner' },
            { userId: ids.admin!, role: 'manager' },
          ],
        },
      },
    });
    this.projectId = project.id;
    this.userIds = ids;

    const completed = await this.prisma.task.create({
      data: {
        projectId: project.id,
        title: 'Phase4token login checklist',
        description: 'phase4token full-text task body',
        status: TaskStatus.done,
        priority: TaskPriority.high,
        assigneeId: ids.member!,
        createdBy: ids.member!,
        dueDate: new Date('2026-01-08T00:00:00.000Z'),
        completedAt: new Date('2026-01-05T10:00:00.000Z'),
        createdAt: new Date('2026-01-01T10:00:00.000Z'),
      },
    });
    const overdue = await this.prisma.task.create({
      data: {
        projectId: project.id,
        title: 'Phase4token overdue follow-up',
        description: 'phase4token second task body',
        status: TaskStatus.todo,
        priority: TaskPriority.medium,
        assigneeId: null,
        createdBy: ids.member!,
        dueDate: new Date('2026-01-06T00:00:00.000Z'),
        createdAt: new Date('2026-01-02T10:00:00.000Z'),
      },
    });
    await this.prisma.auditLog.create({
      data: {
        userId: ids.member!,
        projectId: project.id,
        taskId: completed.id,
        module: 'task',
        action: 'task.updated',
        entityId: completed.id,
        oldData: { status: TaskStatus.todo },
        newData: { status: TaskStatus.done },
        createdAt: new Date('2026-01-05T10:00:00.000Z'),
      },
    });
    await this.prisma.taskComment.create({
      data: {
        taskId: completed.id,
        authorId: ids.member!,
        content: 'phase4token comment about the login flow',
        createdAt: new Date('2026-01-04T10:00:00.000Z'),
      },
    });
    this.taskId = completed.id;
    this.overdueTaskId = overdue.id;
  }

  projectId = '';
  taskId = '';
  overdueTaskId = '';
  userIds: Record<string, string> = {};

  async login(email: string = PHASE4_USERS.member): Promise<SessionTokens> {
    const response = await this.http
      .post('/api/v1/auth/login')
      .send({ email, password: PHASE4_PASSWORD })
      .expect(200);
    return unwrap<{ tokens: SessionTokens }>(response).tokens;
  }

  bearer(token: string): string {
    return `Bearer ${token}`;
  }

  async close(): Promise<void> {
    await this.app.close();
    await this.moduleRef.close();
  }
}
