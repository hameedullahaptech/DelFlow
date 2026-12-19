import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuthAuditService } from '../../common/services/auth-audit.service';
import { ClockService } from '../../common/services/clock.service';
import { SUPER_ADMIN_ROLE, type PermissionKey } from '../permissions/permission.catalog';
import { PermissionsService } from '../permissions/permissions.service';
import { UsersService } from '../users/users.service';

export interface RoleListItem {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly permissions: PermissionsService,
    private readonly audit: AuthAuditService,
    @Optional() private readonly users?: UsersService,
  ) {}

  async list(): Promise<{ items: RoleListItem[]; total: number }> {
    const roles = await this.prisma.role.findMany({
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
      select: {
        id: true,
        name: true,
        description: true,
        isSystem: true,
        createdAt: true,
        updatedAt: true,
        permissions: { select: { permission: { select: { key: true } } } },
        _count: { select: { users: true } },
      },
    });

    return {
      items: roles.map((role) => ({
        id: role.id,
        name: role.name,
        description: role.description,
        isSystem: role.isSystem,
        permissions: role.permissions.map((relation) => relation.permission.key),
        userCount: role._count.users,
        createdAt: role.createdAt,
        updatedAt: role.updatedAt,
      })),
      total: roles.length,
    };
  }

  async create(
    input: {
      name: string;
      description?: string;
      permissionKeys: string[];
    },
    actorId?: string,
  ): Promise<RoleListItem> {
    this.assertValidName(input.name);
    const permissionIds = await this.resolvePermissionIds(input.permissionKeys);

    try {
      const role = await this.prisma.role.create({
        data: {
          name: input.name,
          description: input.description,
          isSystem: false,
          permissions: {
            create: permissionIds.map((permissionId) => ({ permissionId })),
          },
        },
      });
      this.audit.record('role.created', {
        ...(actorId ? { actorId } : {}),
        targetId: role.id,
        role: role.name,
      });
      return this.findById(role.id);
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Role name is already in use');
      }
      throw error;
    }
  }

  async update(
    id: string,
    input: { description?: string; permissionKeys?: string[] },
    actorId?: string,
  ): Promise<RoleListItem> {
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) throw new NotFoundException('Role not found');
    if (role.isSystem) throw new BadRequestException('System roles cannot be modified');
    if (role.name === SUPER_ADMIN_ROLE)
      throw new ForbiddenException('Super admin role is protected');

    if (input.permissionKeys) {
      const permissionIds = await this.resolvePermissionIds(input.permissionKeys);
      await this.prisma.$transaction([
        this.prisma.rolePermission.deleteMany({ where: { roleId: id } }),
        this.prisma.rolePermission.createMany({
          data: permissionIds.map((permissionId) => ({ roleId: id, permissionId })),
        }),
        this.prisma.role.update({
          where: { id },
          data: { description: input.description },
        }),
      ]);
    } else {
      await this.prisma.role.update({ where: { id }, data: { description: input.description } });
    }

    this.audit.record('role.updated', {
      ...(actorId ? { actorId } : {}),
      targetId: id,
      role: role.name,
    });
    const assigned = await this.prisma.userRole.findMany({
      where: { roleId: id },
      select: { userId: true },
    });
    await this.invalidateUsers(assigned.map((entry) => entry.userId));
    return this.findById(id);
  }

  async delete(id: string, actorId?: string): Promise<void> {
    const role = await this.prisma.role.findUnique({ where: { id } });
    if (!role) throw new NotFoundException('Role not found');
    if (role.isSystem || role.name === SUPER_ADMIN_ROLE) {
      throw new BadRequestException('System roles cannot be deleted');
    }
    const assigned = await this.prisma.userRole.findMany({
      where: { roleId: id },
      select: { userId: true },
    });
    await this.prisma.role.delete({ where: { id } });
    this.audit.record('role.deleted', {
      ...(actorId ? { actorId } : {}),
      targetId: id,
      role: role.name,
    });
    await this.invalidateUsers(assigned.map((entry) => entry.userId));
  }

  async assign(roleId: string, userId: string, actorId: string): Promise<void> {
    const role = await this.prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new NotFoundException('Role not found');
    const user = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
    if (!user) throw new NotFoundException('User not found');
    if (role.name === SUPER_ADMIN_ROLE && actorId === userId) {
      throw new ForbiddenException('You cannot assign super_admin to yourself');
    }

    await this.prisma.$transaction([
      this.prisma.userRole.upsert({
        where: { userId_roleId: { userId, roleId } },
        update: { assignedAt: this.clock.date() },
        create: { userId, roleId, assignedAt: this.clock.date() },
      }),
    ]);
    this.audit.record('role.assigned', { actorId, userId, role: role.name });
    await this.invalidateUsers([userId]);
  }

  async remove(roleId: string, userId: string, actorId: string): Promise<void> {
    const role = await this.prisma.role.findUnique({ where: { id: roleId } });
    if (!role) throw new NotFoundException('Role not found');
    if (role.name === SUPER_ADMIN_ROLE) await this.assertNotLastSuperAdmin(userId);

    await this.prisma.$transaction([
      this.prisma.userRole.deleteMany({ where: { userId, roleId } }),
    ]);
    this.audit.record('role.removed', { actorId, userId, role: role.name });
    await this.invalidateUsers([userId]);
  }

  private async invalidateUsers(userIds: string[]): Promise<void> {
    await Promise.all(
      [...new Set(userIds)].map(async (userId) => {
        await this.permissions.invalidateUser(userId);
        if (this.users) await this.users.invalidateCachedUser(userId);
      }),
    );
  }

  async getRoleNames(userId: string): Promise<string[]> {
    const assignments = await this.prisma.userRole.findMany({
      where: { userId },
      select: { role: { select: { name: true } } },
    });
    return assignments.map((assignment) => assignment.role.name);
  }

  private async assertNotLastSuperAdmin(userId: string): Promise<void> {
    const activeSuperAdminFilter = {
      role: { name: SUPER_ADMIN_ROLE },
      user: { deletedAt: null, isActive: true },
    } satisfies Prisma.UserRoleWhereInput;
    const targetAssignments = await this.prisma.userRole.count({
      where: { ...activeSuperAdminFilter, userId },
    });
    if (targetAssignments === 0) return;

    const totalActive = await this.prisma.userRole.count({ where: activeSuperAdminFilter });
    if (totalActive <= 1) {
      throw new BadRequestException('Cannot remove the last super_admin assignment');
    }
  }

  private assertValidName(name: string): void {
    if (!/^[a-z][a-z0-9_]*$/.test(name) || name.length < 2 || name.length > 50) {
      throw new BadRequestException(
        'Role name must be 2-50 characters in lowercase snake_case starting with a letter',
      );
    }
  }

  private async resolvePermissionIds(keys: string[]): Promise<string[]> {
    const unique = [...new Set(keys)] as PermissionKey[];
    for (const key of unique) {
      if (!this.permissions.isValid(key)) {
        throw new BadRequestException(`Unknown permission: ${key}`);
      }
    }
    const records = await this.prisma.permission.findMany({
      where: { key: { in: unique } },
      select: { id: true },
    });
    if (records.length !== unique.length) {
      throw new BadRequestException('One or more permissions are not seeded');
    }
    return records.map((record) => record.id);
  }

  private async findById(id: string): Promise<RoleListItem> {
    const role = await this.prisma.role.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        description: true,
        isSystem: true,
        createdAt: true,
        updatedAt: true,
        permissions: { select: { permission: { select: { key: true } } } },
        _count: { select: { users: true } },
      },
    });
    if (!role) throw new NotFoundException('Role not found');
    return {
      id: role.id,
      name: role.name,
      description: role.description,
      isSystem: role.isSystem,
      permissions: role.permissions.map((relation) => relation.permission.key),
      userCount: role._count.users,
      createdAt: role.createdAt,
      updatedAt: role.updatedAt,
    };
  }
}
