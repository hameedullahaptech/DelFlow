import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMarkAllNotificationsRead, useUnreadNotificationCount } from '@/hooks/use-notifications';
import { useNotificationPolling } from '@/hooks/use-notification-polling';
import { dashboardQueryKeys, notificationsQueryKeys } from '@/hooks/query-keys';
import {
  getUnreadNotificationCount,
  markAllNotificationsRead,
} from '@/services/notifications.service';

jest.mock('@/services/notifications.service', () => ({
  getUnreadNotificationCount: jest.fn(),
  markAllNotificationsRead: jest.fn(),
}));

const getCount = getUnreadNotificationCount as jest.Mock;
const markAll = markAllNotificationsRead as jest.Mock;

let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe('Phase 3 React Query hooks', () => {
  beforeEach(() => {
    client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
        mutations: { retry: false },
      },
    });
    getCount.mockResolvedValue({ count: 3 });
    markAll.mockResolvedValue({ updated: 3 });
  });

  it('loads the unread count under the shared notification key', async () => {
    const { result } = renderHook(() => useUnreadNotificationCount(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ count: 3 });
    expect(client.getQueryData(notificationsQueryKeys.unreadCount)).toEqual({ count: 3 });
  });

  it('invalidates notification and dashboard views after read-all', async () => {
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useMarkAllNotificationsRead(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync();
    });
    expect(markAll).toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: notificationsQueryKeys.all });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: dashboardQueryKeys.all });
  });
});

describe('useNotificationPolling', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('polls on a plain interval, backs off after failures, and clears timers on unmount', async () => {
    const poll = jest.fn().mockResolvedValueOnce(true).mockRejectedValueOnce(new Error('offline'));
    const { unmount } = renderHook(() =>
      useNotificationPolling({ poll, intervalMs: 1_000, baseRetryMs: 100, maxRetryMs: 400 }),
    );

    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });
    expect(poll).toHaveBeenCalledTimes(1);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(1_000);
    });
    expect(poll).toHaveBeenCalledTimes(2);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(100);
    });
    expect(poll).toHaveBeenCalledTimes(3);

    unmount();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(60_000);
    });
    expect(poll).toHaveBeenCalledTimes(3);
  });
});
