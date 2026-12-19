import type { ReactNode } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ActivityTimeline } from '@/components/activity/activity-timeline';
import { BarChart } from '@/components/charts/bar-chart';
import { LineChart } from '@/components/charts/line-chart';
import { DashboardView } from '@/components/dashboard/dashboard-view';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { NotificationCenter } from '@/components/notifications/notification-center';
import { useDashboardSummary } from '@/hooks/use-dashboard';
import {
  useDeleteNotification,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadNotificationCount,
} from '@/hooks/use-notifications';

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, ...props }: { children: ReactNode; href: string }) => (
    <a {...props}>{children}</a>
  ),
}));

const push = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const notify = jest.fn();
jest.mock('@/hooks/use-toast', () => ({ useToast: () => ({ notify }) }));

jest.mock('@/hooks/use-dashboard', () => ({ useDashboardSummary: jest.fn() }));

jest.mock('@/hooks/use-notifications', () => ({
  useNotifications: jest.fn(),
  useUnreadNotificationCount: jest.fn(),
  useMarkNotificationRead: jest.fn(),
  useMarkAllNotificationsRead: jest.fn(),
  useDeleteNotification: jest.fn(),
}));

const useNotificationsMock = useNotifications as jest.Mock;
const useCountMock = useUnreadNotificationCount as jest.Mock;
const useMarkOneMock = useMarkNotificationRead as jest.Mock;
const useMarkAllMock = useMarkAllNotificationsRead as jest.Mock;
const useDeleteMock = useDeleteNotification as jest.Mock;
const useSummaryMock = useDashboardSummary as jest.Mock;

const markOne = jest.fn().mockResolvedValue(undefined);
const markAll = jest.fn().mockResolvedValue({ updated: 1 });
const remove = jest.fn().mockResolvedValue(undefined);
const ID = '4bc92b78-d39c-48a9-858f-d89aae422722';

function notification() {
  return {
    id: ID,
    userId: ID,
    type: 'task_assigned',
    payload: {
      title: 'You were assigned',
      message: 'Review the new task',
      actionUrl: `/projects/${ID}/tasks/${ID}`,
    },
    isRead: false,
    createdAt: '2026-11-28T00:00:00.000Z',
  };
}

function listData() {
  return {
    data: { items: [notification()], meta: { total: 1, page: 1, pageSize: 20 } },
    isPending: false,
    isError: false,
    error: null,
    refetch: jest.fn(),
    isFetching: false,
  };
}

beforeEach(() => {
  useNotificationsMock.mockReturnValue(listData());
  useCountMock.mockReturnValue({
    data: { count: 1 },
    isPending: false,
    isError: false,
    error: null,
    refetch: jest.fn(),
  });
  useMarkOneMock.mockReturnValue({ mutateAsync: markOne, isPending: false });
  useMarkAllMock.mockReturnValue({ mutateAsync: markAll, isPending: false });
  useDeleteMock.mockReturnValue({ mutateAsync: remove, isPending: false });
});

describe('Phase 3 presentational components', () => {
  it('renders an accessible activity timeline and its empty state', () => {
    const { rerender } = render(
      <ActivityTimeline
        items={[
          {
            id: ID,
            action: 'Task created',
            description: 'Created Review API',
            entityType: 'task',
            entityId: ID,
            actor: { id: ID, name: 'Admin User' },
            createdAt: '2026-11-28T00:00:00.000Z',
          },
        ]}
      />,
    );
    expect(screen.getByRole('list', { name: 'Activity timeline' })).toBeVisible();
    expect(screen.getByText('Task created')).toBeVisible();
    expect(screen.getByText('Admin User')).toBeVisible();
    expect(screen.getByText(/·/)).toBeVisible();

    rerender(<ActivityTimeline items={[]} />);
    expect(screen.getByText('No activity yet')).toBeVisible();
  });

  it('renders dependency-free SVG charts with accessible labels', () => {
    render(
      <>
        <BarChart
          data={[
            { label: 'todo', value: 3 },
            { label: 'done', value: 1 },
          ]}
          ariaLabel="Task status distribution bar chart"
        />
        <LineChart
          data={[{ date: '2026-11-28', completed: 1, created: 3 }]}
          ariaLabel="Task completion trend line chart"
        />
      </>,
    );
    expect(screen.getByRole('img', { name: 'Task status distribution bar chart' })).toBeVisible();
    expect(screen.getByRole('img', { name: 'Task completion trend line chart' })).toBeVisible();
  });

  it('shows bell badge, preview, and mark-read action', async () => {
    const user = userEvent.setup();
    render(<NotificationBell />);
    await user.click(screen.getByRole('button', { name: 'Notifications, 1 unread' }));
    expect(screen.getByRole('dialog', { name: 'Notification preview' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'You were assigned' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Mark You were assigned as read' }));
    await waitFor(() => expect(markOne).toHaveBeenCalledWith(ID));
  });

  it('lists notifications and forwards read-all and delete actions', async () => {
    const user = userEvent.setup();
    render(<NotificationCenter />);
    expect(screen.getByRole('list', { name: 'Notifications' })).toBeVisible();
    expect(screen.getByText('Unread', { exact: true })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Read all' }));
    await waitFor(() => expect(markAll).toHaveBeenCalled());

    await user.click(screen.getByRole('button', { name: 'Delete You were assigned' }));
    await user.click(screen.getByRole('button', { name: 'Delete notification' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith(ID));
  });

  it('shows notification loading, error and empty states', () => {
    useNotificationsMock.mockReturnValueOnce({
      ...listData(),
      data: undefined,
      isPending: true,
    });
    const { rerender } = render(<NotificationCenter />);
    expect(screen.getByLabelText('Loading notifications')).toBeVisible();

    useNotificationsMock.mockReturnValueOnce({
      ...listData(),
      data: undefined,
      isError: true,
      error: new Error('API unavailable'),
    });
    rerender(<NotificationCenter />);
    expect(screen.getByRole('alert')).toBeVisible();

    useNotificationsMock.mockReturnValueOnce({
      ...listData(),
      data: { items: [], meta: { total: 0, page: 1, pageSize: 20 } },
    });
    rerender(<NotificationCenter />);
    expect(screen.getByText('No notifications')).toBeVisible();
  });

  it('binds dashboard stats, charts, widgets and quick actions', () => {
    useSummaryMock.mockReturnValue({
      data: {
        stats: {
          totalProjects: 2,
          openTasks: 3,
          completedThisWeek: 1,
          overdueTasks: 0,
          unreadNotifications: 1,
        },
        charts: {
          statusDistribution: [{ label: 'todo', value: 3 }],
          completionTrend: [{ date: '2026-11-28', completed: 1, created: 3 }],
        },
        recentProjects: [
          {
            id: ID,
            name: 'Apollo',
            status: 'active',
            updatedAt: '2026-11-28T00:00:00.000Z',
            viewerRole: 'owner',
          },
        ],
        recentTasks: [
          {
            id: ID,
            title: 'Review API',
            status: 'todo',
            priority: 'high',
            projectId: ID,
            projectName: 'Apollo',
            dueDate: null,
            updatedAt: '2026-11-28T00:00:00.000Z',
          },
        ],
        recentActivity: [],
        recentNotifications: [notification()],
      },
      isPending: false,
      isError: false,
      error: null,
      refetch: jest.fn(),
    });

    render(<DashboardView />);
    expect(screen.getByRole('heading', { name: 'Overview', level: 1 })).toBeVisible();
    expect(screen.getByTestId('stat-totalProjects')).toHaveTextContent('2');
    expect(screen.getByRole('img', { name: 'Task status distribution bar chart' })).toBeVisible();
    expect(screen.getByRole('img', { name: 'Task completion trend line chart' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Apollo' })).toHaveAttribute('href', `/projects/${ID}`);
    expect(screen.getByRole('link', { name: 'Review API' })).toHaveAttribute(
      'href',
      `/projects/${ID}/tasks/${ID}`,
    );
    expect(screen.getByRole('link', { name: 'Browse projects' })).toHaveAttribute(
      'href',
      '/projects',
    );
  });
});
