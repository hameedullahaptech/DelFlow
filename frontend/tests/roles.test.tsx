import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RolesView } from '@/components/roles/roles-view';
import { getCurrentUser } from '@/services/auth.service';
import { listPermissions } from '@/services/permissions.service';
import { createRole, listRoles, updateRole } from '@/services/roles.service';
import type { Role } from '@/types/role.type';
import { renderWithProviders } from './test-utils';

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

jest.mock('@/services/auth.service', () => ({
  getCurrentUser: jest.fn(),
  login: jest.fn(),
  logout: jest.fn(),
}));

jest.mock('@/services/permissions.service', () => ({ listPermissions: jest.fn() }));

jest.mock('@/services/users.service', () => ({
  listUsers: jest.fn().mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 100 }),
  getUser: jest.fn(),
  createUser: jest.fn(),
  updateUser: jest.fn(),
  setUserActive: jest.fn(),
  deleteUser: jest.fn(),
  getProfile: jest.fn(),
  updateProfile: jest.fn(),
}));

jest.mock('@/services/roles.service', () => ({
  listRoles: jest.fn(),
  createRole: jest.fn(),
  updateRole: jest.fn(),
  deleteRole: jest.fn(),
  assignRole: jest.fn(),
  removeRole: jest.fn(),
}));

const mockedGetCurrentUser = jest.mocked(getCurrentUser);
const mockedListRoles = jest.mocked(listRoles);
const mockedListPermissions = jest.mocked(listPermissions);
const mockedCreateRole = jest.mocked(createRole);
const mockedUpdateRole = jest.mocked(updateRole);

const memberRole: Role = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'member',
  description: 'Baseline access',
  isSystem: true,
  permissions: ['users:read', 'roles:read'],
  userCount: 3,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const customRole: Role = {
  ...memberRole,
  id: '22222222-2222-4222-8222-222222222222',
  name: 'auditor',
  description: null,
  isSystem: false,
  permissions: ['users:read'],
  userCount: 0,
};

const admin = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  email: 'admin@delflow.test',
  firstName: 'Ada',
  lastName: 'Admin',
  roles: ['super_admin'],
  permissions: [
    'users:read',
    'users:create',
    'users:update',
    'users:delete',
    'roles:read',
    'roles:create',
    'roles:update',
    'roles:delete',
    'roles:assign',
  ],
};

describe('RolesView', () => {
  beforeEach(() => {
    mockedGetCurrentUser.mockResolvedValue(admin);
    mockedListRoles.mockResolvedValue({ items: [memberRole, customRole], total: 2 });
    mockedListPermissions.mockResolvedValue([
      { key: 'users:read', description: 'View users and user profiles', baseline: true },
      { key: 'users:create', description: 'Create users', baseline: false },
      { key: 'roles:read', description: 'View roles and permissions', baseline: true },
    ]);
    mockedCreateRole.mockResolvedValue(customRole);
    mockedUpdateRole.mockResolvedValue(customRole);
  });

  it('lists roles with their effective permissions', async () => {
    renderWithProviders(<RolesView />);

    expect(await screen.findByText('member')).toBeInTheDocument();
    expect(screen.getByText('auditor')).toBeInTheDocument();
    expect(screen.getAllByText('users:read').length).toBeGreaterThan(0);
    expect(screen.getByText('System')).toBeInTheDocument();
  });

  it('creates a custom role with the selected permissions', async () => {
    const user = userEvent.setup();
    renderWithProviders(<RolesView />);
    await screen.findByText('member');

    await user.click(screen.getByRole('button', { name: 'Create role' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/^Name/), 'test_viewer');
    await user.click(within(dialog).getByRole('checkbox', { name: /users:read/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Create role' }));

    await waitFor(() =>
      expect(mockedCreateRole).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'test_viewer', permissionKeys: ['users:read'] }),
      ),
    );
  });

  it('saves description and permission changes from the role edit dialog', async () => {
    const user = userEvent.setup();
    renderWithProviders(<RolesView />);
    await screen.findByText('auditor');

    await user.click(screen.getByRole('button', { name: 'Edit auditor' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Description/), 'Read-only access');
    await user.click(within(dialog).getByRole('checkbox', { name: /users:create/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(mockedUpdateRole).toHaveBeenCalledWith(
        customRole.id,
        expect.objectContaining({
          permissionKeys: expect.arrayContaining(['users:read', 'users:create']),
        }),
      ),
    );
  });

  it('hides privileged role actions for members', async () => {
    mockedGetCurrentUser.mockResolvedValue({
      ...admin,
      permissions: ['users:read', 'roles:read'],
    });
    renderWithProviders(<RolesView />);
    await screen.findByText('member');

    expect(screen.queryByRole('button', { name: 'Create role' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit auditor' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /assign member to user/i }),
    ).not.toBeInTheDocument();
  });
});
