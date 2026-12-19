import { render, screen, waitFor } from '@testing-library/react';
import { useRouter } from 'next/navigation';
import { SessionRefreshGate } from '@/components/auth/session-refresh-gate';

jest.mock('next/navigation', () => ({ useRouter: jest.fn() }));

const mockedUseRouter = jest.mocked(useRouter);
const replace = jest.fn();
const refresh = jest.fn();
const fetchMock = jest.fn();

describe('SessionRefreshGate', () => {
  beforeEach(() => {
    global.fetch = fetchMock as unknown as typeof fetch;
    mockedUseRouter.mockReturnValue({ replace, refresh } as unknown as ReturnType<
      typeof useRouter
    >);
  });

  it('renders immediately when the server already resolved a session', () => {
    render(
      <SessionRefreshGate hasServerUser>
        <p>Protected content</p>
      </SessionRefreshGate>,
    );

    expect(screen.getByText('Protected content')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks the BFF to refresh and re-renders the server layout on success', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true } as Response);

    render(
      <SessionRefreshGate hasServerUser={false}>
        <p>Protected content</p>
      </SessionRefreshGate>,
    );

    expect(screen.getByText(/Restoring your session/)).toBeInTheDocument();
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', {
        credentials: 'same-origin',
        cache: 'no-store',
      }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(replace).not.toHaveBeenCalled();
  });

  it('redirects to login when the BFF cannot recover the session', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false } as Response);

    render(
      <SessionRefreshGate hasServerUser={false}>
        <p>Protected content</p>
      </SessionRefreshGate>,
    );

    await waitFor(() => expect(replace).toHaveBeenCalledWith('/login'));
    expect(refresh).not.toHaveBeenCalled();
  });
});
