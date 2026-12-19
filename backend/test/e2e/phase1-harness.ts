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
import { QUEUE_NAMES } from '../../src/queues/queue.constants';
import { QueueRegistryService } from '../../src/queues/queue-registry.service';

export const ADMIN_EMAIL = 'admin@phase1.test';
export const MEMBER_EMAIL = 'member@phase1.test';
export const ADMIN_PASSWORD = 'AdminPass1!';
export const MEMBER_PASSWORD = 'MemberPass1!';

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

export class Phase1Harness {
  private constructor(
    private readonly moduleRef: TestingModule,
    readonly app: INestApplication,
    readonly prisma: PrismaService,
    readonly redis: RedisService,
    readonly email: EmailService,
    readonly queues: QueueRegistryService,
  ) {}

  static async create(): Promise<Phase1Harness> {
    // Fast password hashing keeps the isolated integration suite deterministic.
    process.env.BCRYPT_ROUNDS = '4';
    process.env.ENABLE_DEV_MAIL_INBOX = 'true';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = moduleRef.createNestApplication();
    configureApplication(app);
    await app.init();
    return new Phase1Harness(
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
    await this.queues.get(QUEUE_NAMES.EMAIL).drain(true);
    await this.prisma.rolePermission.deleteMany();
    await this.prisma.userRole.deleteMany();
    await this.prisma.passwordResetToken.deleteMany();
    await this.prisma.refreshToken.deleteMany();
    await this.prisma.user.deleteMany();
    await this.prisma.permission.deleteMany();
    await this.prisma.role.deleteMany();
    await seedPermissionsAndRoles(this.prisma);

    const superAdmin = await this.prisma.role.findUniqueOrThrow({
      where: { name: SUPER_ADMIN_ROLE },
    });
    const member = await this.prisma.role.findUniqueOrThrow({ where: { name: MEMBER_ROLE } });
    await this.prisma.user.create({
      data: {
        email: ADMIN_EMAIL,
        passwordHash: hashSync(ADMIN_PASSWORD, 4),
        firstName: 'Phase',
        lastName: 'Administrator',
        timezone: 'UTC',
        roles: { create: { roleId: superAdmin.id } },
      },
    });
    await this.prisma.user.create({
      data: {
        email: MEMBER_EMAIL,
        passwordHash: hashSync(MEMBER_PASSWORD, 4),
        firstName: 'Phase',
        lastName: 'Member',
        timezone: 'UTC',
        roles: { create: { roleId: member.id } },
      },
    });
  }

  async login(
    email: string = ADMIN_EMAIL,
    password: string = ADMIN_PASSWORD,
  ): Promise<SessionTokens> {
    const response = await this.http
      .post('/api/v1/auth/login')
      .send({ email, password })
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
