import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProfileView } from '@/components/profile/profile-view';
import { getProfile, updateProfile } from '@/services/users.service';
import { renderWithProviders } from './test-utils';

jest.mock('@/services/users.service', () => ({
  getProfile: jest.fn(),
  updateProfile: jest.fn(),
  listUsers: jest.fn(),
  setUserActive: jest.fn(),
  deleteUser: jest.fn(),
}));

const mockedGetProfile = jest.mocked(getProfile);
const mockedUpdateProfile = jest.mocked(updateProfile);

const profile = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  email: 'admin@delflow.test',
  firstName: 'Ada',
  lastName: 'Admin',
  avatarUrl: null,
  timezone: 'UTC',
  isActive: true,
  lastLoginAt: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  roles: ['super_admin'],
  permissions: ['users:read'],
};

describe('ProfileView', () => {
  beforeEach(() => {
    mockedGetProfile.mockResolvedValue(profile);
    mockedUpdateProfile.mockResolvedValue(profile);
  });

  it('loads the profile and submits edited details', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ProfileView />);

    const firstName = await screen.findByLabelText(/first name/i);
    expect(firstName).toHaveValue('Ada');
    expect(screen.getByLabelText(/email/i)).toHaveValue('admin@delflow.test');

    await user.clear(screen.getByLabelText(/last name/i));
    await user.type(screen.getByLabelText(/last name/i), 'Lovelace');
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() =>
      expect(mockedUpdateProfile).toHaveBeenCalledWith(
        expect.objectContaining({ firstName: 'Ada', lastName: 'Lovelace', timezone: 'UTC' }),
      ),
    );
  });

  it('shows accessible validation for an empty first name', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ProfileView />);
    const firstName = await screen.findByLabelText(/first name/i);

    await user.clear(firstName);
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('First name is required');
    expect(firstName).toHaveAttribute('aria-invalid', 'true');
    expect(mockedUpdateProfile).not.toHaveBeenCalled();
  });
});
