import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';
import { forgotPassword } from '@/services/auth.service';
import { renderWithProviders } from './test-utils';

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

jest.mock('@/services/auth.service', () => ({ forgotPassword: jest.fn() }));

const mockedForgotPassword = jest.mocked(forgotPassword);

describe('ForgotPasswordForm', () => {
  it('rejects an invalid email before calling the service', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ForgotPasswordForm />);

    await user.type(screen.getByLabelText(/email/i), 'not-an-email');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));

    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(mockedForgotPassword).not.toHaveBeenCalled();
  });

  it('shows the generic backend message after a valid request', async () => {
    const user = userEvent.setup();
    mockedForgotPassword.mockResolvedValue('If the account exists, a reset link has been sent.');
    renderWithProviders(<ForgotPasswordForm />);

    await user.type(screen.getByLabelText(/email/i), 'member@delflow.test');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));

    expect(
      await screen.findByText('If the account exists, a reset link has been sent.'),
    ).toBeInTheDocument();
    expect(mockedForgotPassword).toHaveBeenCalledWith({ email: 'member@delflow.test' });
  });
});
