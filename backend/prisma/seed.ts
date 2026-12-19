import { PrismaClient } from '@prisma/client';
import { seedPermissionsAndRoles } from '../src/modules/permissions/permission.seed';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  const result = await prisma.$queryRaw<Array<{ ok: number }>>`SELECT 1 AS ok`;
  if (result[0]?.ok !== 1) {
    throw new Error('Seed connectivity check failed');
  }

  await seedPermissionsAndRoles(prisma);
  const [permissions, roles] = await Promise.all([
    prisma.permission.count(),
    prisma.role.count({ where: { isSystem: true } }),
  ]);
  console.log(
    `Phase 1 seed complete: ${permissions} permissions and ${roles} system roles are present.`,
  );
  console.log('No administrator account is seeded. Use pnpm bootstrap:admin explicitly.');
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error instanceof Error ? error.message : 'Unknown error');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
