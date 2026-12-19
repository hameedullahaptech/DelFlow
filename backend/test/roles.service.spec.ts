import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthAuditService } from '../src/common/services/auth-audit.service';
import type { ClockService } from '../src/common/services/clock.service';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import { PermissionsService } from '../src/modules/permissions/permissions.service';
import { RolesService } from '../src/modules/roles/roles.service';

const NOW = 1_700_000_000_000;

const roleRecord = (overrides: Record<string, unknown> = {}) => ({
  id: 'role-1',
  name: 'project_viewer',
  description: 'Read-only role',
  isSystem: false,
  createdAt: new Date(NOW),
  updatedAt: new Date(NOW),
  permissions: [{ permission: { key: 'users:read' } }],
  _count: { users: 2 },
  ...overrides,
});

const duplicateError = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '6.19.3',
  });

function createHarness() {
  const prisma = {
    role: {
      findMany: jest.fn(async () => []),
      findUnique: jest.fn(async () => null),
      create: jest.fn(async () => ({})),
      update: jest.fn(async () => ({})),
      delete: jest.fn(async () => ({})),
    },
    rolePermission: {
      deleteMany: jest.fn(async () => ({ count: 0 })),
      createMany: jest.fn(async () => ({ count: 0 })),
    },
    permission: { findMany: jest.fn(async () => []) },
    user: { findFirst: jest.fn(async () => null) },
    userRole: {
      upsert: jest.fn(async () => ({})),
      deleteMany: jest.fn(async () => ({ count: 1 })),
      count: jest.fn(async () => 0),
      findMany: jest.fn(async () => []),
    },
    $transaction: jest.fn(async (operations: unknown) =>
      Array.isArray(operations) ? Promise.all(operations) : Promise.resolve([]),
    ),
  } as unknown as PrismaService;

  const clock = { now: () => NOW, date: () => new Date(NOW) } as unknown as ClockService;
  const permissions = new PermissionsService(prisma);
  const audit = { record: jest.fn() } as unknown as AuthAuditService;

  return {
    service: new RolesService(prisma, clock, permissions, audit),
    prisma,
    clock,
    permissions,
    audit,
  };
}

describe('RolesService', () => {
  describe('list and name validation', () => {
    it('maps system roles, permission keys and assigned-user counts', async () => {
      const h = createHarness();
      jest
        .mocked(h.prisma.role.findMany)
        .mockResolvedValue([
          roleRecord({ name: 'super_admin', isSystem: true, permissions: [] }),
          roleRecord(),
        ] as never);

      const result = await h.service.list();

      expect(h.prisma.role.findMany).toHaveBeenCalledWith({
        orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
        select: expect.objectContaining({ _count: { select: { users: true } } }),
      });
      expect(result.total).toBe(2);
      expect(result.items[0]).toMatchObject({
        name: 'super_admin',
        isSystem: true,
        permissions: [],
        userCount: 2,
      });
      expect(result.items[1]).toMatchObject({
        name: 'project_viewer',
        permissions: ['users:read'],
      });
    });

    it.each(['Admin', 'super-admin', '2cool', 'x', 'x'.repeat(51), 'has space'])(
      'rejects the invalid role name %s',
      async (name: string) => {
        const h = createHarness();

        await expect(h.service.create({ name, permissionKeys: ['users:read'] })).rejects.toThrow(
          new BadRequestException(
            'Role name must be 2-50 characters in lowercase snake_case starting with a letter',
          ),
        );
        expect(h.prisma.permission.findMany).not.toHaveBeenCalled();
      },
    );

    it('accepts lowercase snake_case names', async () => {
      const h = createHarness();
      jest
        .mocked(h.prisma.role.findUnique)
        .mockResolvedValue(roleRecord({ name: 'project_viewer2' }) as never);
      jest
        .mocked(h.prisma.permission.findMany)
        .mockResolvedValue([{ id: 'permission-1' }] as never);
      jest.mocked(h.prisma.role.create).mockResolvedValue({ id: 'role-1' } as never);

      await expect(
        h.service.create({ name: 'project_viewer2', permissionKeys: ['users:read'] }),
      ).resolves.toMatchObject({ name: 'project_viewer2' });
    });
  });

  describe('create', () => {
    it('maps validated permission keys to ids and creates a custom role transactionally', async () => {
      const h = createHarness();
      jest
        .mocked(h.prisma.permission.findMany)
        .mockResolvedValue([{ id: 'permission-1' }, { id: 'permission-2' }] as never);
      jest
        .mocked(h.prisma.role.create)
        .mockResolvedValue({ id: 'role-1', name: 'project_viewer' } as never);
      jest.mocked(h.prisma.role.findUnique).mockResolvedValue(roleRecord() as never);

      const result = await h.service.create(
        {
          name: 'project_viewer',
          description: 'Read-only role',
          permissionKeys: ['users:read', 'roles:read', 'users:read'],
        },
        'actor-1',
      );

      expect(h.prisma.permission.findMany).toHaveBeenCalledWith({
        where: { key: { in: ['users:read', 'roles:read'] } },
        select: { id: true },
      });
      expect(h.prisma.role.create).toHaveBeenCalledWith({
        data: {
          name: 'project_viewer',
          description: 'Read-only role',
          isSystem: false,
          permissions: {
            create: [{ permissionId: 'permission-1' }, { permissionId: 'permission-2' }],
          },
        },
      });
      expect(result).toMatchObject({
        id: 'role-1',
        name: 'project_viewer',
        isSystem: false,
        permissions: ['users:read'],
        userCount: 2,
      });
      expect(h.audit.record).toHaveBeenCalledWith('role.created', {
        actorId: 'actor-1',
        targetId: 'role-1',
        role: 'project_viewer',
      });
    });

    it('rejects unknown permission keys before querying the database', async () => {
      const h = createHarness();
      jest.spyOn(h.permissions, 'isValid').mockReturnValue(false);

      await expect(
        h.service.create({ name: 'project_viewer', permissionKeys: ['nope'] }),
      ).rejects.toThrow(new BadRequestException('Unknown permission: nope'));
      expect(h.prisma.permission.findMany).not.toHaveBeenCalled();
    });

    it('rejects permission keys that are not seeded', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.permission.findMany).mockResolvedValue([]);

      await expect(
        h.service.create({ name: 'project_viewer', permissionKeys: ['users:read'] }),
      ).rejects.toThrow(new BadRequestException('One or more permissions are not seeded'));
      expect(h.prisma.role.create).not.toHaveBeenCalled();
    });

    it('maps a duplicate role name to a conflict', async () => {
      const h = createHarness();
      jest
        .mocked(h.prisma.permission.findMany)
        .mockResolvedValue([{ id: 'permission-1' }] as never);
      jest.mocked(h.prisma.role.create).mockRejectedValue(duplicateError());

      await expect(
        h.service.create({ name: 'project_viewer', permissionKeys: ['users:read'] }),
      ).rejects.toThrow(new ConflictException('Role name is already in use'));
    });

    it('throws NotFound when the newly created role cannot be reloaded', async () => {
      const h = createHarness();
      jest
        .mocked(h.prisma.permission.findMany)
        .mockResolvedValue([{ id: 'permission-1' }] as never);
      jest.mocked(h.prisma.role.create).mockResolvedValue({
        id: 'role-1',
        name: 'project_viewer',
      } as never);
      // role.findUnique intentionally stays null, as it would be after a concurrent delete.

      await expect(
        h.service.create({ name: 'project_viewer', permissionKeys: ['users:read'] }),
      ).rejects.toThrow(new NotFoundException('Role not found'));
    });

    it('propagates unexpected database errors', async () => {
      const h = createHarness();
      const failure = new Error('database offline');
      jest
        .mocked(h.prisma.permission.findMany)
        .mockResolvedValue([{ id: 'permission-1' }] as never);
      jest.mocked(h.prisma.role.create).mockRejectedValue(failure);

      await expect(
        h.service.create({ name: 'project_viewer', permissionKeys: ['users:read'] }),
      ).rejects.toBe(failure);
    });
  });

  describe('update', () => {
    it('refuses to modify system and protected super_admin roles', async () => {
      const system = createHarness();
      jest
        .mocked(system.prisma.role.findUnique)
        .mockResolvedValue(roleRecord({ isSystem: true }) as never);
      await expect(system.service.update('role-1', { description: 'changed' })).rejects.toThrow(
        new BadRequestException('System roles cannot be modified'),
      );

      const protectedRole = createHarness();
      jest
        .mocked(protectedRole.prisma.role.findUnique)
        .mockResolvedValue(roleRecord({ name: 'super_admin' }) as never);
      await expect(
        protectedRole.service.update('role-1', { description: 'changed' }),
      ).rejects.toThrow(new ForbiddenException('Super admin role is protected'));

      expect(system.prisma.role.update).not.toHaveBeenCalled();
      expect(protectedRole.prisma.role.update).not.toHaveBeenCalled();
    });

    it('replaces permissions and the description in one transaction', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.role.findUnique).mockResolvedValue(roleRecord() as never);
      jest
        .mocked(h.prisma.permission.findMany)
        .mockResolvedValue([{ id: 'permission-2' }, { id: 'permission-3' }] as never);
      jest.mocked(h.prisma.role.update).mockResolvedValue({} as never);

      const result = await h.service.update(
        'role-1',
        {
          description: 'Updated role',
          permissionKeys: ['roles:read', 'users:update'],
        },
        'actor-1',
      );

      expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
      const operations = jest.mocked(h.prisma.$transaction).mock
        .calls[0]?.[0] as unknown as unknown[];
      expect(operations).toHaveLength(3);
      await Promise.all(operations);
      expect(h.prisma.rolePermission.deleteMany).toHaveBeenCalledWith({
        where: { roleId: 'role-1' },
      });
      expect(h.prisma.rolePermission.createMany).toHaveBeenCalledWith({
        data: [
          { roleId: 'role-1', permissionId: 'permission-2' },
          { roleId: 'role-1', permissionId: 'permission-3' },
        ],
      });
      expect(h.prisma.role.update).toHaveBeenCalledWith({
        where: { id: 'role-1' },
        data: { description: 'Updated role' },
      });
      expect(h.audit.record).toHaveBeenCalledWith('role.updated', {
        actorId: 'actor-1',
        targetId: 'role-1',
        role: 'project_viewer',
      });
      expect(result).toMatchObject({ id: 'role-1', userCount: 2 });
    });

    it('updates only the description when no permission keys are supplied', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.role.findUnique).mockResolvedValue(roleRecord() as never);
      jest.mocked(h.prisma.role.update).mockResolvedValue({} as never);

      await h.service.update('role-1', { description: 'New description' });

      expect(h.prisma.role.update).toHaveBeenCalledWith({
        where: { id: 'role-1' },
        data: { description: 'New description' },
      });
      expect(h.prisma.$transaction).not.toHaveBeenCalled();
      expect(h.prisma.rolePermission.deleteMany).not.toHaveBeenCalled();
    });

    it('throws NotFound for missing roles', async () => {
      const h = createHarness();

      await expect(h.service.update('missing', { description: 'x' })).rejects.toThrow(
        new NotFoundException('Role not found'),
      );
      expect(h.prisma.role.update).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('refuses to delete system or super_admin roles', async () => {
      for (const overrides of [{ isSystem: true }, { name: 'super_admin' }]) {
        const h = createHarness();
        jest.mocked(h.prisma.role.findUnique).mockResolvedValue(roleRecord(overrides) as never);

        await expect(h.service.delete('role-1')).rejects.toThrow(
          new BadRequestException('System roles cannot be deleted'),
        );
        expect(h.prisma.role.delete).not.toHaveBeenCalled();
      }
    });

    it('deletes a custom role and audits it', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.role.findUnique).mockResolvedValue(roleRecord() as never);

      await h.service.delete('role-1', 'actor-1');

      expect(h.prisma.role.delete).toHaveBeenCalledWith({ where: { id: 'role-1' } });
      expect(h.audit.record).toHaveBeenCalledWith('role.deleted', {
        actorId: 'actor-1',
        targetId: 'role-1',
        role: 'project_viewer',
      });
    });

    it('throws NotFound when deleting a missing role', async () => {
      const h = createHarness();

      await expect(h.service.delete('missing')).rejects.toThrow(
        new NotFoundException('Role not found'),
      );
    });
  });

  describe('assign and remove', () => {
    it('upserts the assignment with the clock timestamp and audits the actor', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.role.findUnique).mockResolvedValue(roleRecord() as never);
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue({ id: 'user-1' } as never);

      await h.service.assign('role-1', 'user-1', 'actor-1');

      expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
      const operations = jest.mocked(h.prisma.$transaction).mock
        .calls[0]?.[0] as unknown as unknown[];
      await Promise.all(operations);
      expect(h.prisma.userRole.upsert).toHaveBeenCalledWith({
        where: { userId_roleId: { userId: 'user-1', roleId: 'role-1' } },
        update: { assignedAt: new Date(NOW) },
        create: { userId: 'user-1', roleId: 'role-1', assignedAt: new Date(NOW) },
      });
      expect(h.audit.record).toHaveBeenCalledWith('role.assigned', {
        actorId: 'actor-1',
        userId: 'user-1',
        role: 'project_viewer',
      });
    });

    it('blocks self-assignment of super_admin', async () => {
      const h = createHarness();
      jest
        .mocked(h.prisma.role.findUnique)
        .mockResolvedValue(roleRecord({ name: 'super_admin' }) as never);
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue({ id: 'actor-1' } as never);

      await expect(h.service.assign('role-1', 'actor-1', 'actor-1')).rejects.toThrow(
        new ForbiddenException('You cannot assign super_admin to yourself'),
      );
      expect(h.prisma.$transaction).not.toHaveBeenCalled();
    });

    it('allows assigning super_admin to another user', async () => {
      const h = createHarness();
      jest
        .mocked(h.prisma.role.findUnique)
        .mockResolvedValue(roleRecord({ name: 'super_admin' }) as never);
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue({ id: 'user-2' } as never);

      await expect(h.service.assign('role-1', 'user-2', 'actor-1')).resolves.toBeUndefined();
      expect(h.prisma.userRole.upsert).toHaveBeenCalled();
    });

    it('throws NotFound for an unknown role or a deleted/missing user on assign', async () => {
      const missingRole = createHarness();
      await expect(missingRole.service.assign('role-1', 'user-1', 'actor-1')).rejects.toThrow(
        new NotFoundException('Role not found'),
      );

      const missingUser = createHarness();
      jest.mocked(missingUser.prisma.role.findUnique).mockResolvedValue(roleRecord() as never);
      await expect(missingUser.service.assign('role-1', 'user-1', 'actor-1')).rejects.toThrow(
        new NotFoundException('User not found'),
      );
    });

    it('removes an assignment and audits it', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.role.findUnique).mockResolvedValue(roleRecord() as never);

      await h.service.remove('role-1', 'user-1', 'actor-1');

      expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
      const operations = jest.mocked(h.prisma.$transaction).mock
        .calls[0]?.[0] as unknown as unknown[];
      await Promise.all(operations);
      expect(h.prisma.userRole.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', roleId: 'role-1' },
      });
      expect(h.audit.record).toHaveBeenCalledWith('role.removed', {
        actorId: 'actor-1',
        userId: 'user-1',
        role: 'project_viewer',
      });
    });

    it('blocks removing the last active super_admin assignment', async () => {
      const h = createHarness();
      jest
        .mocked(h.prisma.role.findUnique)
        .mockResolvedValue(roleRecord({ name: 'super_admin' }) as never);
      jest.mocked(h.prisma.userRole.count).mockResolvedValue(1);

      await expect(h.service.remove('role-1', 'user-1', 'actor-1')).rejects.toThrow(
        new BadRequestException('Cannot remove the last super_admin assignment'),
      );
      expect(h.prisma.userRole.count).toHaveBeenCalledWith({
        where: {
          role: { name: 'super_admin' },
          user: { deletedAt: null, isActive: true },
        },
      });
      expect(h.prisma.userRole.deleteMany).not.toHaveBeenCalled();
    });

    it('skips the super_admin guard when the target user has no super_admin assignment', async () => {
      const h = createHarness();
      jest
        .mocked(h.prisma.role.findUnique)
        .mockResolvedValue(roleRecord({ name: 'super_admin' }) as never);
      jest.mocked(h.prisma.userRole.count).mockResolvedValue(0);

      await expect(h.service.remove('role-1', 'user-1', 'actor-1')).resolves.toBeUndefined();

      expect(h.prisma.userRole.count).toHaveBeenCalledTimes(1);
      expect(h.prisma.userRole.count).toHaveBeenCalledWith({
        where: {
          role: { name: 'super_admin' },
          user: { deletedAt: null, isActive: true },
          userId: 'user-1',
        },
      });
      expect(h.prisma.userRole.deleteMany).toHaveBeenCalled();
    });

    it('allows removing super_admin from a user when another active admin remains', async () => {
      const h = createHarness();
      jest
        .mocked(h.prisma.role.findUnique)
        .mockResolvedValue(roleRecord({ name: 'super_admin' }) as never);
      jest
        .mocked(h.prisma.userRole.count)
        .mockImplementation(
          jest.fn(async (args: { where: { userId?: string } }) =>
            args.where.userId ? 1 : 2,
          ) as never,
        );

      await expect(h.service.remove('role-1', 'user-1', 'actor-1')).resolves.toBeUndefined();
      expect(h.prisma.userRole.count).toHaveBeenCalledTimes(2);
      expect(h.prisma.userRole.deleteMany).toHaveBeenCalled();
    });

    it('throws NotFound for an unknown role on remove', async () => {
      const h = createHarness();

      await expect(h.service.remove('missing', 'user-1', 'actor-1')).rejects.toThrow(
        new NotFoundException('Role not found'),
      );
    });

    it('returns role names for a user', async () => {
      const h = createHarness();
      jest
        .mocked(h.prisma.userRole.findMany)
        .mockResolvedValue([
          { role: { name: 'member' } },
          { role: { name: 'project_viewer' } },
        ] as never);

      await expect(h.service.getRoleNames('user-1')).resolves.toEqual(['member', 'project_viewer']);
      expect(h.prisma.userRole.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        select: { role: { select: { name: true } } },
      });
    });
  });
});
