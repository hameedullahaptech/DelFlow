import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ResetPasswordForm } from '@/components/auth/reset-password-form';
import { resetPassword } from '@/services/auth.service';
import { renderWithProviders } from './test-utils';

const routerPush = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, replace: jest.fn(), refresh: jest.fn() }),
}));

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

jest.mock('@/services/auth.service', () => ({ resetPassword: jest.fn() }));

const mockedResetPassword = jest.mocked(resetPassword);
const token = 'b0e8f8a6-9f2e-4b0e-b1e2-6d7d0f2a4c11';

describe('ResetPasswordForm', () => {
  it('validates password policy and confirmation match', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ResetPasswordForm initialToken={token} />);

    await user.type(screen.getByLabelText(/new password/i), 'weak');
    await user.click(screen.getByRole('button', { name: /reset password/i }));

    expect(await screen.findByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(mockedResetPassword).not.toHaveBeenCalled();
  });

  it('submits token and new password and returns to login', async () => {
    const user = userEvent.setup();
    mockedResetPassword.mockResolvedValue('Password updated.');
    renderWithProviders(<ResetPasswordForm initialToken={token} />);

    await user.type(screen.getByLabelText(/new password/i), 'NewSecure1');
    await user.type(screen.getByLabelText(/confirm password/i), 'NewSecure1');
    await user.click(screen.getByRole('button', { name: /reset password/i }));

    await waitFor(() =>
      expect(mockedResetPassword).toHaveBeenCalledWith({
        token,
        password: 'NewSecure1',
        confirmPassword: 'NewSecure1',
      }),
    );
    await waitFor(() => expect(routerPush).toHaveBeenCalledWith('/login'));
  });
});
