import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginForm } from '@/components/auth/login-form';
import { login } from '@/services/auth.service';
import { renderWithProviders } from './test-utils';

const routerReplace = jest.fn();
const routerRefresh = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: routerReplace, refresh: routerRefresh, push: jest.fn() }),
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

jest.mock('@/services/auth.service', () => ({
  login: jest.fn(),
  logout: jest.fn(),
  getCurrentUser: jest.fn(),
}));

const mockedLogin = jest.mocked(login);

describe('LoginForm', () => {
  beforeEach(() => {
    mockedLogin.mockResolvedValue({
      id: 'f6d9d5a2-eb6d-4c6d-9fb2-e23c9f5d6a11',
      email: 'admin@delflow.test',
      firstName: 'Ada',
      lastName: 'Admin',
      roles: ['super_admin'],
      permissions: ['users:read', 'roles:read'],
    });
  });

  it('shows validation errors and does not submit invalid credentials', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LoginForm />);

    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(mockedLogin).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/email/i)).toHaveAttribute('aria-invalid', 'true');
  });

  it('submits valid credentials and navigates to the dashboard', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LoginForm />);

    await user.type(screen.getByLabelText(/email/i), 'admin@delflow.test');
    await user.type(screen.getByLabelText(/password/i), 'Admin123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() =>
      expect(mockedLogin).toHaveBeenCalledWith({
        email: 'admin@delflow.test',
        password: 'Admin123!',
      }),
    );
    await waitFor(() => expect(routerReplace).toHaveBeenCalledWith('/dashboard'));
  });

  it('renders an accessible alert when the API rejects the credentials', async () => {
    const user = userEvent.setup();
    mockedLogin.mockRejectedValue(new Error('Invalid credentials'));
    renderWithProviders(<LoginForm />);

    await user.type(screen.getByLabelText(/email/i), 'admin@delflow.test');
    await user.type(screen.getByLabelText(/password/i), 'WrongPass1');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Invalid credentials');
    expect(routerReplace).not.toHaveBeenCalled();
  });
});
