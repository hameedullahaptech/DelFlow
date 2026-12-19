import 'reflect-metadata';
import { hashSync } from 'bcryptjs';
import type { INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { configureApplication } from '../../src/app.setup';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/database/prisma/prisma.service';
import { EmailService } from '../../src/modules/email/email.service';
import { MEMBER_ROLE, SUPER_ADMIN_ROLE } from '../../src/modules/permissions/permission.catalog';
import { seedPermissionsAndRoles } from '../../src/modules/permissions/permission.seed';
import { RedisService } from '../../src/modules/redis/redis.service';
import { ALL_QUEUE_NAMES } from '../../src/queues/queue.constants';
import { QueueRegistryService } from '../../src/queues/queue-registry.service';

export const PHASE2_PASSWORD = 'Phase2Pass1!';
export const PHASE2_USERS = {
  admin: 'admin@phase2.test',
  owner: 'owner@phase2.test',
  manager: 'manager@phase2.test',
  contributor: 'contributor@phase2.test',
  viewer: 'viewer@phase2.test',
  outsider: 'outsider@phase2.test',
  inactive: 'inactive@phase2.test',
  noPermission: 'noperm@phase2.test',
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

export class Phase2Harness {
  private constructor(
    private readonly moduleRef: TestingModule,
    readonly app: INestApplication,
    readonly prisma: PrismaService,
    readonly redis: RedisService,
    readonly email: EmailService,
    readonly queues: QueueRegistryService,
  ) {}

  static async create(): Promise<Phase2Harness> {
    process.env.BCRYPT_ROUNDS = '4';
    process.env.ENABLE_DEV_MAIL_INBOX = 'true';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = moduleRef.createNestApplication();
    configureApplication(app);
    await app.init();
    return new Phase2Harness(
      moduleRef,
      app,
      moduleRef.get(PrismaService),
      moduleRef.get(RedisService),
      moduleRef.get(EmailService),
      moduleRef.get(QueueRegistryService),
    );
  }

  get http(): ReturnType<typeof request> {
    return request(this.app.getHttpServer());
  }

  async reset(): Promise<void> {
    await this.redis.connection.flushdb();
    for (const name of ALL_QUEUE_NAMES) await this.queues.get(name).drain(true);

    await this.prisma.taskAttachment.deleteMany();
    await this.prisma.taskComment.deleteMany();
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
    const restrictedRole = await this.prisma.role.create({
      data: { name: 'phase2_restricted', description: 'No Phase 2 permissions', isSystem: false },
    });
    const restrictedPermission = await this.prisma.permission.findUniqueOrThrow({
      where: { key: 'users:read' },
    });
    await this.prisma.rolePermission.create({
      data: { roleId: restrictedRole.id, permissionId: restrictedPermission.id },
    });

    const users = Object.values(PHASE2_USERS);
    for (const email of users) {
      const role = email === PHASE2_USERS.admin ? adminRole : memberRole;
      const assignedRole = email === PHASE2_USERS.noPermission ? restrictedRole : role;
      await this.prisma.user.create({
        data: {
          email,
          passwordHash: hashSync(PHASE2_PASSWORD, 4),
          firstName: email.split('@')[0]!.replace(/[^a-z]/gi, ' '),
          lastName: 'Tester',
          timezone: 'UTC',
          isActive: email !== PHASE2_USERS.inactive,
          roles: { create: { roleId: assignedRole.id } },
        },
      });
    }
  }

  async userId(email: string): Promise<string> {
    return (await this.prisma.user.findUniqueOrThrow({ where: { email } })).id;
  }

  async login(email: string = PHASE2_USERS.admin): Promise<SessionTokens> {
    const response = await this.http
      .post('/api/v1/auth/login')
      .send({ email, password: PHASE2_PASSWORD })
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
