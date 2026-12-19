import type { ReactNode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GlobalSearchDialog } from '@/components/search/global-search-dialog';
import { ReportsView } from '@/components/reports/reports-view';
import { SettingsView } from '@/components/settings/settings-view';

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, ...props }: { children: ReactNode; href: string }) => (
    <a {...props}>{children}</a>
  ),
}));
const push = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/projects/p1',
}));

const notify = jest.fn();
jest.mock('@/hooks/use-toast', () => ({ useToast: () => ({ notify }) }));

jest.mock('@/hooks/use-search', () => ({
  useDebouncedValue: (v: string) => v,
  useGlobalSearch: jest.fn(),
}));
jest.mock('@/hooks/use-reports', () => ({
  useProjectReportSummary: jest.fn(),
  useCreateReportExport: jest.fn(),
  useReportExportStatus: jest.fn(),
  useDownloadReportExport: jest.fn(),
  downloadBlob: jest.fn(),
}));
jest.mock('@/hooks/use-settings', () => ({
  useMySettings: jest.fn(),
  useSystemSettings: jest.fn(),
  useUpdateMySettings: jest.fn(),
  useUpdateSystemSettings: jest.fn(),
}));
let mockPermissions: string[] = [];
jest.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({ can: (p: string) => mockPermissions.includes(p) }),
}));

const { useGlobalSearch } = jest.requireMock('@/hooks/use-search');
const reports = jest.requireMock('@/hooks/use-reports');
const settings = jest.requireMock('@/hooks/use-settings');

describe('Phase 4 components', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPermissions = ['settings:read', 'settings:update'];
    useGlobalSearch.mockReturnValue({
      data: {
        projects: [{ id: 'p1', name: 'Alpha', description: 'Desc', type: 'project' }],
        tasks: [
          {
            id: 't1',
            title: 'Task A',
            description: null,
            projectId: 'p1',
            projectName: 'Alpha',
            status: 'todo',
            type: 'task',
          },
        ],
        comments: [{ id: 'c1', taskId: 't1', projectId: 'p1', preview: 'hello', type: 'comment' }],
        meta: { total: 3, page: 1, pageSize: 10 },
        query: 'a',
        normalizedQuery: 'a',
      },
      isPending: false,
      isError: false,
    });
    reports.useProjectReportSummary.mockReturnValue({
      data: {
        projectId: 'p1',
        period: { from: '2026-11-01', to: '2026-11-29' },
        totals: { tasks: 5, completed: 2, open: 2, overdue: 1, completionRate: 40 },
        completionOverTime: [{ date: '2026-11-01', completed: 1, created: 2, remaining: 4 }],
        burndown: [{ date: '2026-11-01', remaining: 4, ideal: 4 }],
        workload: [{ userId: 'u1', name: 'Ada', open: 1, inProgress: 1, overdue: 0, total: 2 }],
        overdueTasks: [
          {
            id: 't1',
            title: 'Late',
            dueDate: '2026-11-01',
            status: 'todo',
            priority: 'high',
            assigneeId: 'u1',
            assigneeName: 'Ada',
          },
        ],
        history: { statusTransitionsAvailable: false, note: 'No transitions' },
      },
      isPending: false,
      isError: false,
      refetch: jest.fn(),
    });
    reports.useCreateReportExport.mockReturnValue({
      mutateAsync: jest.fn().mockResolvedValue({
        jobId: 'job1',
        status: 'waiting',
        format: 'csv',
        requestedAt: 'now',
        downloadUrl: null,
      }),
      isPending: false,
    });
    reports.useReportExportStatus.mockReturnValue({
      data: {
        jobId: 'job1',
        status: 'completed',
        format: 'csv',
        projectId: 'p1',
        requestedAt: 'now',
        completedAt: 'later',
        rowCount: 1,
        downloadUrl: '/dl',
        errorMessage: null,
      },
    });
    reports.useDownloadReportExport.mockReturnValue({
      mutateAsync: jest
        .fn()
        .mockResolvedValue({ blob: new Blob(['a']), fileName: 'r.csv', contentType: 'text/csv' }),
      isPending: false,
    });
    reports.downloadBlob.mockImplementation(() => {});
    settings.useMySettings.mockReturnValue({
      data: {
        scope: 'user',
        settings: {
          notifications: { emailEnabled: true, inAppEnabled: true, dueSoonReminders: false },
          theme: 'system',
          defaults: { taskView: 'list', pageSize: 20 },
        },
      },
      isPending: false,
      isError: false,
      refetch: jest.fn(),
    });
    settings.useSystemSettings.mockReturnValue({
      data: {
        scope: 'system',
        settings: {
          notifications: { emailEnabled: false, inAppEnabled: true, dueSoonReminders: true },
          theme: 'light',
          defaults: { taskView: 'board', pageSize: 50 },
        },
      },
      isPending: false,
      isError: false,
      refetch: jest.fn(),
    });
    settings.useUpdateMySettings.mockReturnValue({
      mutateAsync: jest.fn().mockResolvedValue({
        scope: 'user',
        settings: {
          notifications: { emailEnabled: true, inAppEnabled: true, dueSoonReminders: false },
          theme: 'dark',
          defaults: { taskView: 'list', pageSize: 20 },
        },
      }),
      isPending: false,
    });
    settings.useUpdateSystemSettings.mockReturnValue({
      mutateAsync: jest.fn().mockResolvedValue({
        scope: 'system',
        settings: {
          notifications: { emailEnabled: false, inAppEnabled: true, dueSoonReminders: true },
          theme: 'light',
          defaults: { taskView: 'board', pageSize: 50 },
        },
      }),
      isPending: false,
    });
  });

  it('renders global search results and navigates on click', async () => {
    const user = userEvent.setup();
    render(<GlobalSearchDialog open onClose={() => {}} />);
    await user.type(screen.getByLabelText('Global search'), 'a');
    expect(screen.getAllByText('Alpha').length).toBeGreaterThan(0);
    expect(screen.getByText('Task A').closest('a')).toHaveAttribute(
      'href',
      '/projects/p1/tasks/t1',
    );
  });

  it('keeps global search disabled for whitespace-only input', async () => {
    const user = userEvent.setup();
    render(<GlobalSearchDialog open onClose={() => {}} />);
    await user.type(screen.getByLabelText('Global search'), '   ');
    expect(useGlobalSearch).toHaveBeenLastCalledWith(expect.objectContaining({ q: '' }), false);
  });

  it('renders report summary and export controls', async () => {
    const user = userEvent.setup();
    render(<ReportsView projectId="p1" />);
    expect(screen.getByRole('heading', { name: 'Reports' })).toBeVisible();
    expect(screen.getByText('Completion rate')).toBeVisible();
    expect(screen.getByText('Late')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Request export' }));
    await waitFor(() => expect(reports.useCreateReportExport().mutateAsync).toHaveBeenCalled());
  });

  it('renders settings tabs and saves user settings', async () => {
    const user = userEvent.setup();
    render(<SettingsView />);
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeVisible();
    expect(screen.getByRole('tab', { name: 'System' })).toBeVisible();
    await user.click(screen.getAllByRole('button', { name: 'Save settings' })[0]);
    await waitFor(() => expect(settings.useUpdateMySettings().mutateAsync).toHaveBeenCalled());
  });

  it('hides the System tab and skips system settings without settings permissions', async () => {
    mockPermissions = [];
    render(<SettingsView />);
    expect(screen.queryByRole('tab', { name: 'System' })).toBeNull();
    expect(settings.useSystemSettings).toHaveBeenCalledWith(false);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save settings' })).not.toBeDisabled(),
    );
  });

  it('hides the System tab and skips system settings for update-only users', () => {
    mockPermissions = ['settings:update'];
    render(<SettingsView />);
    expect(screen.queryByRole('tab', { name: 'System' })).toBeNull();
    expect(settings.useSystemSettings).toHaveBeenCalledWith(false);
  });

  it('shows a read-only System panel for settings:read users', async () => {
    const user = userEvent.setup();
    mockPermissions = ['settings:read'];
    render(<SettingsView />);
    await user.click(screen.getByRole('tab', { name: 'System' }));
    const panel = screen.getByRole('tabpanel');
    for (const checkbox of within(panel).getAllByRole('checkbox')) {
      expect(checkbox).toBeDisabled();
    }
    for (const select of within(panel).getAllByRole('combobox')) {
      expect(select).toBeDisabled();
    }
    expect(within(panel).getByRole('button', { name: 'Save settings' })).toBeDisabled();
    expect(settings.useUpdateSystemSettings().mutateAsync).not.toHaveBeenCalled();
  });

  it('allows system saves for users with both settings permissions', async () => {
    const user = userEvent.setup();
    render(<SettingsView />);
    await user.click(screen.getByRole('tab', { name: 'System' }));
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByRole('button', { name: 'Save settings' })).not.toBeDisabled();
    await user.click(within(panel).getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(settings.useUpdateSystemSettings().mutateAsync).toHaveBeenCalled());
  });

  it('keeps user settings editable without any settings permissions', async () => {
    const user = userEvent.setup();
    mockPermissions = [];
    render(<SettingsView />);
    await user.click(screen.getByRole('button', { name: 'Save settings' }));
    await waitFor(() => expect(settings.useUpdateMySettings().mutateAsync).toHaveBeenCalled());
    expect(settings.useUpdateSystemSettings().mutateAsync).not.toHaveBeenCalled();
  });
});
