import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UsersView } from '@/components/users/users-view';
import { getCurrentUser } from '@/services/auth.service';
import { listUsers, setUserActive, updateUser } from '@/services/users.service';
import type { User } from '@/types/user.type';
import { renderWithProviders } from './test-utils';

jest.mock('@/services/auth.service', () => ({
  getCurrentUser: jest.fn(),
  login: jest.fn(),
  logout: jest.fn(),
}));

jest.mock('@/services/users.service', () => ({
  listUsers: jest.fn(),
  getUser: jest.fn(),
  createUser: jest.fn(),
  updateUser: jest.fn(),
  setUserActive: jest.fn(),
  deleteUser: jest.fn(),
  getProfile: jest.fn(),
  updateProfile: jest.fn(),
}));

const mockedGetCurrentUser = jest.mocked(getCurrentUser);
const mockedListUsers = jest.mocked(listUsers);
const mockedSetUserActive = jest.mocked(setUserActive);
const mockedUpdateUser = jest.mocked(updateUser);

function makeUser(index: number, isActive = true): User {
  return {
    id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    email: `user${index}@delflow.test`,
    firstName: 'Test',
    lastName: `User ${index}`,
    avatarUrl: null,
    timezone: 'UTC',
    isActive,
    lastLoginAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    roles: ['member'],
  };
}

const admin = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  email: 'admin@delflow.test',
  firstName: 'Ada',
  lastName: 'Admin',
  roles: ['super_admin'],
  permissions: ['users:read', 'users:create', 'users:update', 'users:delete', 'roles:read'],
};

const member = { ...admin, roles: ['member'], permissions: ['users:read', 'roles:read'] };

describe('UsersView', () => {
  beforeEach(() => {
    mockedGetCurrentUser.mockResolvedValue(admin);
    mockedListUsers.mockImplementation(async (query) => ({
      items: [makeUser(1), makeUser(2, false)],
      total: query.page === 2 ? 40 : 45,
      page: query.page,
      pageSize: query.pageSize,
    }));
    mockedSetUserActive.mockResolvedValue(makeUser(1));
    mockedUpdateUser.mockResolvedValue(makeUser(1));
  });

  it('renders the paginated user list with status badges', async () => {
    renderWithProviders(<UsersView />);

    expect(await screen.findByText('user1@delflow.test')).toBeInTheDocument();
    expect(screen.getByText('user2@delflow.test')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Users' });
    expect(within(table).getAllByText('Active')).toHaveLength(1);
    expect(within(table).getByText('Inactive')).toBeInTheDocument();
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument();
  });

  it('applies search, status filters, and pagination', async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsersView />);
    await screen.findByText('user1@delflow.test');

    await user.type(screen.getByLabelText('Search users'), 'user1');
    await user.click(screen.getByRole('button', { name: 'Submit search' }));
    await waitFor(() =>
      expect(mockedListUsers).toHaveBeenCalledWith(
        expect.objectContaining({ search: 'user1', page: 1 }),
        expect.anything(),
      ),
    );

    await user.selectOptions(screen.getByLabelText('Status'), 'false');
    await waitFor(() =>
      expect(mockedListUsers).toHaveBeenCalledWith(
        expect.objectContaining({ isActive: 'false', search: 'user1' }),
        expect.anything(),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() =>
      expect(mockedListUsers).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2 }),
        expect.anything(),
      ),
    );
  });

  it('asks for confirmation before deactivating a user', async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsersView />);
    await screen.findByText('user1@delflow.test');

    await user.click(screen.getByRole('button', { name: 'Deactivate' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Deactivate this user?');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(mockedSetUserActive).toHaveBeenCalledWith(makeUser(1).id, false));
  });

  it('saves name changes from the user edit dialog', async () => {
    const user = userEvent.setup();
    renderWithProviders(<UsersView />);
    await screen.findByText('user1@delflow.test');

    await user.click(screen.getByRole('button', { name: 'Edit user1@delflow.test' }));
    const dialog = await screen.findByRole('dialog');
    const firstName = within(dialog).getByLabelText(/First name/);
    await user.clear(firstName);
    await user.type(firstName, 'Updated');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(mockedUpdateUser).toHaveBeenCalledWith(
        makeUser(1).id,
        expect.objectContaining({ firstName: 'Updated' }),
      ),
    );
  });

  it('hides privileged actions for a member account', async () => {
    mockedGetCurrentUser.mockResolvedValue(member);
    renderWithProviders(<UsersView />);
    await screen.findByText('user1@delflow.test');

    expect(screen.queryByRole('button', { name: /create user/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit user/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });
});
