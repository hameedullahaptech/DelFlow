/**
 * Seeds an isolated development database for Phase 2 browser E2E runs.
 * This script is intentionally destructive only against the database named by
 * DATABASE_URL; callers must supply a disposable Phase 2 test database.
 */
import 'reflect-metadata';
import { PrismaClient } from '@prisma/client';
import { hashSync } from 'bcryptjs';
import { MEMBER_ROLE, SUPER_ADMIN_ROLE } from '../src/modules/permissions/permission.catalog';
import { seedPermissionsAndRoles } from '../src/modules/permissions/permission.seed';

const prisma = new PrismaClient();

const PASSWORD = process.env.PHASE2_E2E_PASSWORD ?? 'Phase2Pass1!';
const EMAILS = {
  admin: 'admin@phase2.test',
  owner: 'owner@phase2.test',
  manager: 'manager@phase2.test',
  contributor: 'contributor@phase2.test',
  viewer: 'viewer@phase2.test',
  outsider: 'outsider@phase2.test',
  inactive: 'inactive@phase2.test',
  noPermission: 'noperm@phase2.test',
} as const;

async function main(): Promise<void> {
  await prisma.taskAttachment.deleteMany();
  await prisma.taskComment.deleteMany();
  await prisma.task.deleteMany();
  await prisma.projectMember.deleteMany();
  await prisma.project.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.userRole.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.user.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.role.deleteMany();

  await seedPermissionsAndRoles(prisma);

  const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: SUPER_ADMIN_ROLE } });
  const memberRole = await prisma.role.findUniqueOrThrow({ where: { name: MEMBER_ROLE } });
  const restrictedRole = await prisma.role.create({
    data: { name: 'phase2_restricted', description: 'No Phase 2 permissions', isSystem: false },
  });
  const usersRead = await prisma.permission.findUniqueOrThrow({ where: { key: 'users:read' } });
  await prisma.rolePermission.create({
    data: { roleId: restrictedRole.id, permissionId: usersRead.id },
  });

  for (const [key, email] of Object.entries(EMAILS)) {
    const roleId =
      key === 'admin' ? adminRole.id : key === 'noPermission' ? restrictedRole.id : memberRole.id;
    await prisma.user.create({
      data: {
        email,
        passwordHash: hashSync(PASSWORD, 4),
        firstName: key.charAt(0).toUpperCase() + key.slice(1),
        lastName: 'Tester',
        timezone: 'UTC',
        isActive: key !== 'inactive',
        roles: { create: { roleId } },
      },
    });
  }

  process.stdout.write(`Seeded ${Object.keys(EMAILS).length} Phase 2 E2E users.\n`);
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
