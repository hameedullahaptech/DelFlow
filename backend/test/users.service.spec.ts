import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { compareSync, hashSync } from 'bcryptjs';
import type { AuthAuditService } from '../src/common/services/auth-audit.service';
import type { ClockService } from '../src/common/services/clock.service';
import type { AppConfigService } from '../src/config/app-config.service';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import type { PermissionsService } from '../src/modules/permissions/permissions.service';
import { isValidTimeZone, normalizeEmail, UsersService } from '../src/modules/users/users.service';
import type { SafeUser } from '../src/modules/users/users.types';

const NOW = 1_700_000_000_000;
const CONFIG = { auth: { bcryptRounds: 4 } } as unknown as AppConfigService;

const userRecord = (overrides: Record<string, unknown> = {}) => ({
  id: 'user-1',
  email: 'user@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  avatarUrl: null,
  timezone: 'UTC',
  isActive: true,
  lastLoginAt: null,
  createdAt: new Date(NOW),
  updatedAt: new Date(NOW),
  roles: [{ role: { name: 'member' } }],
  ...overrides,
});

const duplicateError = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '6.19.3',
  });

function createHarness() {
  const prisma = {
    user: {
      findUnique: jest.fn(async () => null),
      findFirst: jest.fn(async () => null),
      findMany: jest.fn(async () => []),
      count: jest.fn(async () => 0),
      create: jest.fn(async () => ({})),
      update: jest.fn(async () => ({})),
    },
    userRole: {
      findMany: jest.fn(async () => []),
      count: jest.fn(async () => 0),
    },
    role: { findUnique: jest.fn(async () => null) },
    refreshToken: { updateMany: jest.fn(async () => ({ count: 1 })) },
    passwordResetToken: { updateMany: jest.fn(async () => ({ count: 1 })) },
    $transaction: jest.fn(async (operations: unknown) =>
      Array.isArray(operations) ? Promise.all(operations) : Promise.resolve([]),
    ),
  } as unknown as PrismaService;

  const clock = {
    now: () => NOW,
    date: () => new Date(NOW),
  } as unknown as ClockService;
  const permissions = {
    getEffectivePermissions: jest.fn(async () => ['users:read']),
    invalidateUser: jest.fn(async () => undefined),
  } as unknown as PermissionsService;
  const audit = { record: jest.fn() } as unknown as AuthAuditService;

  return {
    service: new UsersService(prisma, CONFIG, clock, permissions, audit),
    prisma,
    clock,
    permissions,
    audit,
  };
}

describe('UsersService helpers', () => {
  it('normalizes emails and validates IANA timezones', () => {
    expect(normalizeEmail('  USER@Example.COM ')).toBe('user@example.com');
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Europe/London')).toBe(true);
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });
});

describe('UsersService', () => {
  describe('auth lookups', () => {
    it('normalizes the email for the credential lookup and selects only auth fields', async () => {
      const h = createHarness();

      await h.service.findByEmailForAuth(' USER@Example.com ');

      expect(h.prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'user@example.com' },
        select: {
          id: true,
          email: true,
          passwordHash: true,
          isActive: true,
          deletedAt: true,
        },
      });
    });

    it('looks up an auth user by id and stamps logins with the clock', async () => {
      const h = createHarness();

      await h.service.findByIdForAuth('user-1');
      await h.service.updateLastLogin('user-1');

      expect(h.prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        select: { id: true, email: true, isActive: true, deletedAt: true },
      });
      expect(h.prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { lastLoginAt: new Date(NOW) },
      });
    });

    it('returns role names sorted by name', async () => {
      const h = createHarness();
      jest
        .mocked(h.prisma.userRole.findMany)
        .mockResolvedValue([
          { role: { name: 'super_admin' } },
          { role: { name: 'member' } },
        ] as never);

      await expect(h.service.getRoleNames('user-1')).resolves.toEqual(['super_admin', 'member']);
      expect(h.prisma.userRole.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        select: { role: { select: { name: true } } },
        orderBy: { role: { name: 'asc' } },
      });
    });
  });

  describe('list and serialization', () => {
    it('paginates and filters without leaking passwordHash', async () => {
      const h = createHarness();
      const record = userRecord({ passwordHash: hashSync('SecurePass1', 4) });
      jest.mocked(h.prisma.user.findMany).mockResolvedValue([record] as never);
      jest.mocked(h.prisma.user.count).mockResolvedValue(42);

      const result = await h.service.list({
        page: 3,
        pageSize: 10,
        search: 'ada',
        isActive: false,
      });

      const where = {
        deletedAt: null,
        isActive: false,
        OR: [
          { email: { contains: 'ada', mode: 'insensitive' } },
          { firstName: { contains: 'ada', mode: 'insensitive' } },
          { lastName: { contains: 'ada', mode: 'insensitive' } },
        ],
      };
      expect(h.prisma.user.findMany).toHaveBeenCalledWith({
        where,
        orderBy: { createdAt: 'desc' },
        skip: 20,
        take: 10,
        select: expect.objectContaining({
          roles: { select: { role: { select: { name: true } } } },
        }),
      });
      expect(h.prisma.user.count).toHaveBeenCalledWith({ where });
      expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(result.total).toBe(42);
      expect(result.items[0]).toMatchObject({
        id: 'user-1',
        roles: ['member'],
        email: 'user@example.com',
      });
      expect(result.items[0]).not.toHaveProperty('passwordHash');
      expect(JSON.stringify(result)).not.toContain('passwordHash');
    });

    it('omits optional filters and returns users without roles as an empty array', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.user.findMany).mockResolvedValue([userRecord({ roles: [] })] as never);

      const result = await h.service.list({ page: 1, pageSize: 20 });

      expect(h.prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { deletedAt: null }, skip: 0, take: 20 }),
      );
      expect(result.items[0]?.roles).toEqual([]);
    });

    it('throws NotFound for missing users and serializes found ones safely', async () => {
      const h = createHarness();

      await expect(h.service.findById('missing')).rejects.toThrow(
        new NotFoundException('User not found'),
      );
      expect(h.prisma.user.findFirst).toHaveBeenCalledWith({
        where: { id: 'missing', deletedAt: null },
        select: expect.any(Object),
      });

      jest
        .mocked(h.prisma.user.findFirst)
        .mockResolvedValue(userRecord({ passwordHash: 'secret-hash' }) as never);
      const user = await h.service.findById('user-1');
      expect(user).not.toHaveProperty('passwordHash');
      expect(JSON.stringify(user)).not.toContain('secret-hash');
    });

    it('adds effective permissions to the current user without leaking the hash', async () => {
      const h = createHarness();
      jest
        .mocked(h.prisma.user.findFirst)
        .mockResolvedValue(userRecord({ passwordHash: 'secret' }) as never);

      const result = await h.service.getMe('user-1');

      expect(h.permissions.getEffectivePermissions).toHaveBeenCalledWith('user-1');
      expect(result.permissions).toEqual(['users:read']);
      expect(result).not.toHaveProperty('passwordHash');
    });
  });

  describe('create', () => {
    const input = {
      email: '  USER@Example.com ',
      password: 'SecurePass1',
      firstName: '  Ada ',
      lastName: ' Lovelace ',
    };

    it('normalizes the email, hashes at the configured cost, assigns member and audits', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.role.findUnique).mockResolvedValue({ id: 'role-member' } as never);
      jest.mocked(h.prisma.user.create).mockResolvedValue(userRecord() as never);

      const result = await h.service.create(input, 'actor-1');

      expect(h.prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'user@example.com' },
        select: { id: true, deletedAt: true },
      });
      expect(h.prisma.role.findUnique).toHaveBeenCalledWith({ where: { name: 'member' } });
      const data = jest.mocked(h.prisma.user.create).mock.calls[0]?.[0] as {
        data: {
          email: string;
          passwordHash: string;
          firstName: string;
          lastName: string;
          avatarUrl: string | null;
          timezone: string;
          roles: unknown;
        };
      };
      expect(data.data.email).toBe('user@example.com');
      expect(data.data.firstName).toBe('Ada');
      expect(data.data.lastName).toBe('Lovelace');
      expect(data.data.timezone).toBe('UTC');
      expect(data.data.avatarUrl).toBeNull();
      expect(data.data.passwordHash).toMatch(/^\$2[aby]\$04\$/);
      expect(compareSync('SecurePass1', data.data.passwordHash)).toBe(true);
      expect(data.data.roles).toEqual({ create: { roleId: 'role-member' } });
      expect(result).not.toHaveProperty('passwordHash');
      expect(h.audit.record).toHaveBeenCalledWith('user.created', {
        actorId: 'actor-1',
        userId: 'user-1',
      });
    });

    it('honors an explicit valid timezone and avatar', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.role.findUnique).mockResolvedValue({ id: 'role-member' } as never);
      jest.mocked(h.prisma.user.create).mockResolvedValue(
        userRecord({
          timezone: 'Europe/London',
          avatarUrl: 'https://example.com/a.png',
        }) as never,
      );

      const result = await h.service.create({
        ...input,
        timezone: 'Europe/London',
        avatarUrl: 'https://example.com/a.png',
      });

      expect(jest.mocked(h.prisma.user.create).mock.calls[0]?.[0]).toEqual(
        expect.objectContaining({
          data: expect.objectContaining({
            timezone: 'Europe/London',
            avatarUrl: 'https://example.com/a.png',
          }),
        }),
      );
      expect(result.timezone).toBe('Europe/London');
      expect(result.avatarUrl).toBe('https://example.com/a.png');
    });

    it('rejects an invalid timezone before touching the database', async () => {
      const h = createHarness();

      await expect(h.service.create({ ...input, timezone: 'Nowhere/Invalid' })).rejects.toThrow(
        new BadRequestException('Invalid IANA timezone'),
      );
      expect(h.prisma.user.findUnique).not.toHaveBeenCalled();
      expect(h.prisma.user.create).not.toHaveBeenCalled();
    });

    it('requires the seeded member role', async () => {
      const h = createHarness();

      await expect(h.service.create(input)).rejects.toThrow(
        new InternalServerErrorException('System roles have not been seeded'),
      );
      expect(h.prisma.user.create).not.toHaveBeenCalled();
    });

    it('rejects a duplicate email both at the pre-check and on a P2002 error', async () => {
      const preCheck = createHarness();
      jest.mocked(preCheck.prisma.user.findUnique).mockResolvedValue({ id: 'other' } as never);
      await expect(preCheck.service.create(input)).rejects.toThrow(
        new ConflictException('Email is already in use'),
      );
      expect(preCheck.prisma.role.findUnique).not.toHaveBeenCalled();

      const race = createHarness();
      jest.mocked(race.prisma.role.findUnique).mockResolvedValue({ id: 'role-member' } as never);
      jest.mocked(race.prisma.user.create).mockRejectedValue(duplicateError());
      await expect(race.service.create(input)).rejects.toThrow(
        new ConflictException('Email is already in use'),
      );
    });

    it('propagates unexpected database errors', async () => {
      const h = createHarness();
      const failure = new Error('connection lost');
      jest.mocked(h.prisma.role.findUnique).mockResolvedValue({ id: 'role-member' } as never);
      jest.mocked(h.prisma.user.create).mockRejectedValue(failure);

      await expect(h.service.create(input)).rejects.toBe(failure);
    });
  });

  describe('update', () => {
    it('keeps email immutable, trims strings and validates the timezone', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue(userRecord() as never);
      jest.mocked(h.prisma.user.update).mockResolvedValue(userRecord() as never);

      const result = await h.service.update('user-1', {
        email: 'attacker@example.com',
        passwordHash: 'attacker-hash',
        isActive: true,
        firstName: '  Grace  ',
        lastName: ' Hopper ',
        avatarUrl: null,
        timezone: 'Asia/Tokyo',
      });

      const data = jest.mocked(h.prisma.user.update).mock.calls[0]?.[0] as {
        data: Record<string, unknown>;
      };
      expect(data.data).toEqual({
        firstName: 'Grace',
        lastName: 'Hopper',
        avatarUrl: null,
        timezone: 'Asia/Tokyo',
        isActive: true,
      });
      expect(data.data).not.toHaveProperty('email');
      expect(data.data).not.toHaveProperty('passwordHash');
      expect(result.email).toBe('user@example.com');
      expect(h.audit.record).toHaveBeenCalledWith('user.updated', { userId: 'user-1' });
    });

    it('ignores unknown fields and allows an empty update', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue(userRecord() as never);
      jest.mocked(h.prisma.user.update).mockResolvedValue(userRecord() as never);

      await h.service.update('user-1', { role: 'super_admin', isActive: 'yes', avatarUrl: 42 });

      expect(jest.mocked(h.prisma.user.update).mock.calls[0]?.[0]).toEqual({
        where: { id: 'user-1' },
        data: {},
        select: expect.any(Object),
      });
    });

    it('rejects an invalid timezone and a missing user before updating', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue(userRecord() as never);

      await expect(h.service.update('user-1', { timezone: 'Bad/Zone' })).rejects.toThrow(
        new BadRequestException('Invalid IANA timezone'),
      );
      expect(h.prisma.user.update).not.toHaveBeenCalled();

      jest.mocked(h.prisma.user.findFirst).mockResolvedValue(null);
      await expect(h.service.update('missing', { firstName: 'Ada' })).rejects.toThrow(
        NotFoundException,
      );
    });

    it('maps P2002 errors from the update to a conflict', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue(userRecord() as never);
      jest.mocked(h.prisma.user.update).mockRejectedValue(duplicateError());

      await expect(h.service.update('user-1', { firstName: 'Ada' })).rejects.toThrow(
        new ConflictException('Email is already in use'),
      );
    });

    it('propagates unexpected update errors', async () => {
      const h = createHarness();
      const failure = new Error('database offline');
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue(userRecord() as never);
      jest.mocked(h.prisma.user.update).mockRejectedValue(failure);

      await expect(h.service.update('user-1', { firstName: 'Ada' })).rejects.toBe(failure);
    });

    it('updateMe cannot change the active flag', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue(userRecord() as never);
      jest.mocked(h.prisma.user.update).mockResolvedValue(userRecord() as never);

      await h.service.updateMe('user-1', {
        firstName: 'Ada',
        isActive: false,
        email: 'other@example.com',
      });

      const data = jest.mocked(h.prisma.user.update).mock.calls[0]?.[0] as {
        data: Record<string, unknown>;
      };
      expect(data.data).toEqual({ firstName: 'Ada' });
      expect(h.prisma.userRole.count).not.toHaveBeenCalled();
    });
  });

  describe('status changes and soft deletion', () => {
    it('deactivates and reactivates a regular user with the proper audit events', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue(userRecord() as never);
      jest.mocked(h.prisma.user.update).mockResolvedValue(userRecord() as never);

      await h.service.setActive('user-1', false);
      await h.service.setActive('user-1', true);

      expect(h.prisma.user.update).toHaveBeenNthCalledWith(1, {
        where: { id: 'user-1' },
        data: { isActive: false },
        select: expect.any(Object),
      });
      expect(h.prisma.user.update).toHaveBeenNthCalledWith(2, {
        where: { id: 'user-1' },
        data: { isActive: true },
        select: expect.any(Object),
      });
      expect(h.audit.record).toHaveBeenCalledWith('user.deactivated', { userId: 'user-1' });
      expect(h.audit.record).toHaveBeenCalledWith('user.reactivated', { userId: 'user-1' });
    });

    it('protects the last active super_admin from deactivation and deletion', async () => {
      const superAdminCount = jest.fn(async (args: { where: { userId?: string } }) =>
        args.where.userId ? 1 : 1,
      );

      for (const operation of [
        (h: ReturnType<typeof createHarness>) => h.service.setActive('user-1', false),
        (h: ReturnType<typeof createHarness>) => h.service.update('user-1', { isActive: false }),
        (h: ReturnType<typeof createHarness>) => h.service.softDelete('user-1'),
      ]) {
        const h = createHarness();
        jest.mocked(h.prisma.user.findFirst).mockResolvedValue(userRecord() as never);
        jest.mocked(h.prisma.userRole.count).mockImplementation(superAdminCount as never);

        await expect(operation(h)).rejects.toThrow(
          new ForbiddenException('Cannot disable the last active super_admin'),
        );
        expect(h.prisma.user.update).not.toHaveBeenCalled();
        expect(h.prisma.$transaction).not.toHaveBeenCalled();
      }
    });

    it('allows disabling a super_admin when another active one remains', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue(userRecord() as never);
      jest.mocked(h.prisma.user.update).mockResolvedValue(userRecord() as never);
      jest
        .mocked(h.prisma.userRole.count)
        .mockImplementation(
          jest.fn(async (args: { where: { userId?: string } }) =>
            args.where.userId ? 1 : 2,
          ) as never,
        );

      await expect(h.service.setActive('user-1', false)).resolves.toMatchObject({ id: 'user-1' });
      expect(h.prisma.user.update).toHaveBeenCalled();
    });

    it('soft-deletes in a transaction, revoking refresh tokens and consuming reset tokens', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue(userRecord() as never);

      await h.service.softDelete('user-1');

      expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
      const operations = jest.mocked(h.prisma.$transaction).mock
        .calls[0]?.[0] as unknown as unknown[];
      expect(operations).toHaveLength(3);
      await Promise.all(operations);
      expect(h.prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { deletedAt: new Date(NOW), isActive: false },
      });
      expect(h.prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        data: { revoked: true },
      });
      expect(h.prisma.passwordResetToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        data: { used: true },
      });
      expect(h.audit.record).toHaveBeenCalledWith('user.soft_deleted', { userId: 'user-1' });
    });

    it('skips super_admin protection for users without that role', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue(userRecord() as never);
      jest.mocked(h.prisma.userRole.count).mockResolvedValue(0);

      await h.service.softDelete('user-1');

      expect(h.prisma.userRole.count).toHaveBeenCalledTimes(1);
      expect(h.prisma.user.update).toHaveBeenCalled();
    });

    it('throws when soft-deleting a user that does not exist', async () => {
      const h = createHarness();

      await expect(h.service.softDelete('missing')).rejects.toThrow(NotFoundException);
      expect(h.prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  it('returns a typed SafeUser without any secret fields', async () => {
    const h = createHarness();
    jest
      .mocked(h.prisma.user.findFirst)
      .mockResolvedValue(userRecord({ passwordHash: 'never-exposed' }) as never);

    const safe: SafeUser = await h.service.findById('user-1');

    expect(Object.keys(safe)).toEqual([
      'id',
      'email',
      'firstName',
      'lastName',
      'avatarUrl',
      'timezone',
      'isActive',
      'lastLoginAt',
      'createdAt',
      'updatedAt',
      'roles',
    ]);
  });
});
