import type { PrismaClient } from '@prisma/client';
import {
  ALL_PERMISSION_KEYS,
  BASELINE_PERMISSION_KEYS,
  MEMBER_ROLE,
  PERMISSION_CATALOG,
  SUPER_ADMIN_ROLE,
} from './permission.catalog';

export async function seedPermissionsAndRoles(prisma: PrismaClient): Promise<void> {
  for (const permission of PERMISSION_CATALOG) {
    await prisma.permission.upsert({
      where: { key: permission.key },
      update: { description: permission.description },
      create: { key: permission.key, description: permission.description },
    });
  }

  const systemRoles = [
    {
      name: SUPER_ADMIN_ROLE,
      description: 'Full platform administration',
      keys: ALL_PERMISSION_KEYS,
    },
    {
      name: MEMBER_ROLE,
      description: 'Baseline read access for ordinary members',
      keys: BASELINE_PERMISSION_KEYS,
    },
  ] as const;

  for (const role of systemRoles) {
    const record = await prisma.role.upsert({
      where: { name: role.name },
      update: { description: role.description, isSystem: true },
      create: { name: role.name, description: role.description, isSystem: true },
    });

    for (const key of role.keys) {
      const permission = await prisma.permission.findUniqueOrThrow({ where: { key } });
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: record.id, permissionId: permission.id } },
        update: {},
        create: { roleId: record.id, permissionId: permission.id },
      });
    }
  }
}
