import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ErrorBoundary from '@/app/error';
import Loading from '@/app/loading';

describe('application feedback states', () => {
  it('renders an accessible loading state', () => {
    render(<Loading />);
    expect(screen.getByLabelText(/loading page/i)).toHaveAttribute('aria-busy', 'true');
  });

  it('calls reset when the error boundary button is pressed', async () => {
    const user = userEvent.setup();
    const reset = jest.fn();
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    render(<ErrorBoundary error={new Error('test failure')} reset={reset} />);
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(reset).toHaveBeenCalledTimes(1);
    consoleSpy.mockRestore();
  });
});
