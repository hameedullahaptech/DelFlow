import type { PrismaService } from '../src/database/prisma/prisma.service';
import {
  ALL_PERMISSION_KEYS,
  PERMISSION_CATALOG,
  PERMISSION_KEYS,
} from '../src/modules/permissions/permission.catalog';
import { PermissionsService } from '../src/modules/permissions/permissions.service';

function createHarness() {
  const prisma = {
    userRole: { findMany: jest.fn(async () => []) },
  } as unknown as PrismaService;
  return { service: new PermissionsService(prisma), prisma };
}

describe('PermissionsService', () => {
  it('exposes the full catalog and validates only known keys', async () => {
    const { service } = createHarness();
    const catalog = await service.list();

    expect(catalog).toBe(PERMISSION_CATALOG);
    expect(catalog).toHaveLength(31);
    expect(catalog.filter((item) => item.baseline).map((item) => item.key)).toEqual(
      expect.arrayContaining([
        PERMISSION_KEYS.PROJECTS_READ,
        PERMISSION_KEYS.TASKS_CREATE,
        PERMISSION_KEYS.COMMENTS_READ,
        PERMISSION_KEYS.ATTACHMENTS_READ,
      ]),
    );
    expect(service.isValid(PERMISSION_KEYS.USERS_READ)).toBe(true);
    expect(service.isValid('users:read')).toBe(true);
    expect(service.isValid('users:everything')).toBe(false);
    expect(service.isValid('')).toBe(false);
  });

  it('unions permissions across all roles and deduplicates shared keys', async () => {
    const h = createHarness();
    jest.mocked(h.prisma.userRole.findMany).mockResolvedValue([
      {
        role: {
          permissions: [
            { permission: { key: 'users:read' } },
            { permission: { key: 'roles:read' } },
          ],
        },
      },
      {
        role: {
          permissions: [
            { permission: { key: 'users:read' } },
            { permission: { key: 'users:update' } },
          ],
        },
      },
    ] as never);

    const result = await h.service.getEffectivePermissions('user-1');

    expect(h.prisma.userRole.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      select: {
        role: { select: { permissions: { select: { permission: { select: { key: true } } } } } },
      },
    });
    expect([...result].sort()).toEqual(['roles:read', 'users:read', 'users:update'].sort());
    expect(new Set(result).size).toBe(result.length);
  });

  it('filters out unknown keys returned by the database', async () => {
    const h = createHarness();
    jest.mocked(h.prisma.userRole.findMany).mockResolvedValue([
      {
        role: {
          permissions: [
            { permission: { key: 'users:read' } },
            { permission: { key: 'legacy:secret' } },
            { permission: { key: 'users:delete' } },
          ],
        },
      },
    ] as never);

    const result = await h.service.getEffectivePermissions('user-1');

    expect(result).toEqual(['users:read', 'users:delete']);
    expect(result.every((key) => ALL_PERMISSION_KEYS.includes(key))).toBe(true);
  });

  it('returns no permissions when the user has no roles', async () => {
    const h = createHarness();

    await expect(h.service.getEffectivePermissions('user-1')).resolves.toEqual([]);
  });
});
