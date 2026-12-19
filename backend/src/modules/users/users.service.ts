import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hash } from 'bcryptjs';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuthAuditService } from '../../common/services/auth-audit.service';
import { ClockService } from '../../common/services/clock.service';
import { JsonLoggerService } from '../../common/utils/json-logger.service';
import { CacheService } from '../cache/cache.service';
import { PermissionsService } from '../permissions/permissions.service';
import { MEMBER_ROLE, SUPER_ADMIN_ROLE } from '../permissions/permission.catalog';
import type {
  AuthUserRecord,
  SafeUser,
  UserCredentials,
  UserListQuery,
  UserWithRoles,
} from './users.types';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const PROFILE_CACHE_PREFIX = 'profile:';
export const PROFILE_CACHE_TTL_SECONDS = 60;

export function isValidTimeZone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly clock: ClockService,
    private readonly permissions: PermissionsService,
    private readonly audit: AuthAuditService,
    @Optional() private readonly cache?: CacheService,
    @Optional() private readonly logger?: JsonLoggerService,
  ) {}

  async findByEmailForAuth(email: string): Promise<UserCredentials | null> {
    return this.prisma.user.findUnique({
      where: { email: normalizeEmail(email) },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        isActive: true,
        deletedAt: true,
      },
    });
  }

  async findByIdForAuth(id: string): Promise<AuthUserRecord | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: { id: true, email: true, isActive: true, deletedAt: true },
    });
  }

  async updateLastLogin(id: string): Promise<void> {
    await this.prisma.user.update({
      where: { id },
      data: { lastLoginAt: this.clock.date() },
    });
  }

  async getRoleNames(userId: string): Promise<string[]> {
    const roles = await this.prisma.userRole.findMany({
      where: { userId },
      select: { role: { select: { name: true } } },
      orderBy: { role: { name: 'asc' } },
    });
    return roles.map((assignment) => assignment.role.name);
  }

  async list(query: UserListQuery): Promise<{ items: SafeUser[]; total: number }> {
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.search
        ? {
            OR: [
              { email: { contains: query.search, mode: 'insensitive' } },
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [users, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: this.userSelect(),
      }),
      this.prisma.user.count({ where }),
    ]);

    return { items: users.map((user) => this.toSafeUser(user)), total };
  }

  async findById(id: string): Promise<SafeUser> {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: this.userSelect(),
    });
    if (!user) throw new NotFoundException('User not found');
    return this.toSafeUser(user);
  }

  async getMe(userId: string): Promise<SafeUser> {
    const key = `${PROFILE_CACHE_PREFIX}${userId}`;
    if (this.cache) {
      try {
        const cached = await this.cache.get<SafeUser>(key);
        if (cached && cached.id === userId) return cached;
      } catch (error: unknown) {
        this.warn('Profile cache read failed', error);
      }
    }

    const user = await this.findById(userId);
    const profile: SafeUser = {
      ...user,
      permissions: await this.permissions.getEffectivePermissions(userId),
    };
    if (this.cache) {
      try {
        await this.cache.set(key, profile, PROFILE_CACHE_TTL_SECONDS);
      } catch (error: unknown) {
        this.warn('Profile cache write failed', error);
      }
    }
    return profile;
  }

  async create(
    input: {
      email: string;
      password: string;
      firstName: string;
      lastName: string;
      avatarUrl?: string | null;
      timezone?: string;
    },
    actorId?: string,
  ): Promise<SafeUser> {
    const email = normalizeEmail(input.email);
    const timezone = input.timezone ?? 'UTC';
    if (!isValidTimeZone(timezone)) throw new BadRequestException('Invalid IANA timezone');
    await this.assertEmailAvailable(email);

    const memberRole = await this.prisma.role.findUnique({ where: { name: MEMBER_ROLE } });
    if (!memberRole) throw new InternalServerErrorException('System roles have not been seeded');

    const passwordHash = await hash(input.password, this.config.auth.bcryptRounds);
    try {
      const user = await this.prisma.user.create({
        data: {
          email,
          passwordHash,
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          avatarUrl: input.avatarUrl ?? null,
          timezone,
          roles: { create: { roleId: memberRole.id } },
        },
        select: this.userSelect(),
      });
      this.audit.record('user.created', { ...(actorId ? { actorId } : {}), userId: user.id });
      await this.invalidateCachedUser(user.id);
      return this.toSafeUser(user);
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Email is already in use');
      }
      throw error;
    }
  }

  async update(id: string, input: Record<string, unknown>, actorId?: string): Promise<SafeUser> {
    const data = this.buildUpdateData(input);
    await this.findById(id);
    if (data.isActive === false) await this.assertNotLastSuperAdmin(id);
    try {
      const user = await this.prisma.user.update({
        where: { id },
        data,
        select: this.userSelect(),
      });
      this.audit.record('user.updated', { ...(actorId ? { actorId } : {}), userId: id });
      await this.invalidateCachedUser(id);
      return this.toSafeUser(user);
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Email is already in use');
      }
      throw error;
    }
  }

  async updateMe(id: string, input: Record<string, unknown>): Promise<SafeUser> {
    const data = this.buildUpdateData(input);
    delete data.isActive;
    return this.update(id, data as Record<string, unknown>, id);
  }

  async setActive(id: string, isActive: boolean, actorId?: string): Promise<SafeUser> {
    await this.findById(id);
    if (!isActive) await this.assertNotLastSuperAdmin(id);
    const user = await this.prisma.user.update({
      where: { id },
      data: { isActive },
      select: this.userSelect(),
    });
    this.audit.record(isActive ? 'user.reactivated' : 'user.deactivated', {
      ...(actorId ? { actorId } : {}),
      userId: id,
    });
    await this.invalidateCachedUser(id);
    return this.toSafeUser(user);
  }

  async softDelete(id: string, actorId?: string): Promise<void> {
    await this.findById(id);
    await this.assertNotLastSuperAdmin(id);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id },
        data: { deletedAt: this.clock.date(), isActive: false },
      }),
      this.prisma.refreshToken.updateMany({ where: { userId: id }, data: { revoked: true } }),
      this.prisma.passwordResetToken.updateMany({ where: { userId: id }, data: { used: true } }),
    ]);
    this.audit.record('user.soft_deleted', { ...(actorId ? { actorId } : {}), userId: id });
    await this.invalidateCachedUser(id);
  }

  /** Best-effort local invalidation; TTL remains the fallback across replicas. */
  async invalidateCachedUser(userId: string): Promise<void> {
    await this.permissions.invalidateUser(userId);
    if (!this.cache) return;
    try {
      await this.cache.delete(`${PROFILE_CACHE_PREFIX}${userId}`);
    } catch (error: unknown) {
      this.warn(`Profile cache invalidation failed for ${userId}`, error);
    }
  }

  private warn(message: string, error: unknown): void {
    const detail = error instanceof Error ? error.message : 'unknown error';
    this.logger?.warn(`${message}: ${detail}`, UsersService.name);
  }

  private async assertNotLastSuperAdmin(userId: string): Promise<void> {
    const activeSuperAdminFilter = {
      role: { name: SUPER_ADMIN_ROLE },
      user: { isActive: true, deletedAt: null },
    } satisfies Prisma.UserRoleWhereInput;
    const targetAssignments = await this.prisma.userRole.count({
      where: { ...activeSuperAdminFilter, userId },
    });
    if (targetAssignments === 0) return;

    const totalActive = await this.prisma.userRole.count({ where: activeSuperAdminFilter });
    if (totalActive <= 1) {
      throw new ForbiddenException('Cannot disable the last active super_admin');
    }
  }

  private async assertEmailAvailable(email: string): Promise<void> {
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, deletedAt: true },
    });
    if (existing) throw new ConflictException('Email is already in use');
  }

  private buildUpdateData(input: Record<string, unknown>): Prisma.UserUpdateInput {
    const data: Prisma.UserUpdateInput = {};
    for (const field of ['firstName', 'lastName'] as const) {
      const value = input[field];
      if (typeof value === 'string') data[field] = value.trim();
    }
    if (typeof input.avatarUrl === 'string' || input.avatarUrl === null) {
      data.avatarUrl = input.avatarUrl;
    }
    if (typeof input.timezone === 'string') {
      if (!isValidTimeZone(input.timezone)) throw new BadRequestException('Invalid IANA timezone');
      data.timezone = input.timezone;
    }
    if (typeof input.isActive === 'boolean') data.isActive = input.isActive;
    return data;
  }

  private userSelect() {
    return {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      avatarUrl: true,
      timezone: true,
      isActive: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
      roles: { select: { role: { select: { name: true } } } },
    } satisfies Prisma.UserSelect;
  }

  private toSafeUser(user: UserWithRoles): SafeUser {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      avatarUrl: user.avatarUrl,
      timezone: user.timezone,
      isActive: user.isActive,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      roles: user.roles.map((assignment) => assignment.role.name),
    };
  }
}
