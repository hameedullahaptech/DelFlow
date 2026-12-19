import { apiClient } from '@/services/api-client';
import { ensureCsrfToken } from '@/services/csrf.service';
import {
  createReportExport,
  downloadReportExport,
  getProjectReportSummary,
  getReportExportStatus,
} from '@/services/reports.service';
import { search, searchProject, searchProjectTasks } from '@/services/search.service';
import {
  getMySettings,
  getSystemSettings,
  updateMySettings,
  updateSystemSettings,
} from '@/services/settings.service';

jest.mock('@/services/api-client', () => ({
  apiClient: { get: jest.fn(), post: jest.fn(), patch: jest.fn() },
}));
jest.mock('@/services/csrf.service', () => ({
  ensureCsrfToken: jest.fn().mockResolvedValue(undefined),
}));

const client = apiClient as jest.Mocked<typeof apiClient>;
const ID = '4bc92b78-d39c-48a9-858f-d89aae422722';
function envelope(data: unknown) {
  return { statusCode: 200, data, requestId: 'r', timestamp: '2026-11-29T00:00:00.000Z' };
}

describe('Phase 4 services', () => {
  beforeEach(() => jest.clearAllMocks());

  it('gets project report summary with query params', async () => {
    client.get.mockResolvedValueOnce({
      data: envelope({
        projectId: ID,
        period: { from: '2026-11-01', to: '2026-11-29' },
        totals: { tasks: 1, completed: 1, open: 0, overdue: 0, completionRate: 100 },
        completionOverTime: [],
        burndown: [],
        workload: [],
        overdueTasks: [],
        history: { statusTransitionsAvailable: true, note: '' },
      }),
    });
    const data = await getProjectReportSummary(ID, { from: '2026-11-01', to: '2026-11-29' });
    expect(data.projectId).toBe(ID);
    expect(client.get).toHaveBeenCalledWith(`/projects/${ID}/reports/summary`, {
      params: { from: '2026-11-01', to: '2026-11-29' },
      signal: undefined,
    });
  });

  it('creates report export with CSRF', async () => {
    client.post.mockResolvedValueOnce({
      data: envelope({
        jobId: 'job-1',
        status: 'waiting',
        format: 'csv',
        requestedAt: '2026-11-29T00:00:00.000Z',
        downloadUrl: null,
      }),
    });
    const res = await createReportExport(ID, { format: 'csv', status: 'all' });
    expect(res.jobId).toBe('job-1');
    expect(ensureCsrfToken).toHaveBeenCalled();
    expect(client.post).toHaveBeenCalledWith(`/projects/${ID}/reports/export`, {
      format: 'csv',
      status: 'all',
    });
  });

  it('gets export status and downloads export blob', async () => {
    client.get.mockResolvedValueOnce({
      data: envelope({
        jobId: 'job-1',
        status: 'completed',
        format: 'csv',
        projectId: ID,
        requestedAt: '2026-11-29T00:00:00.000Z',
        completedAt: '2026-11-29T00:01:00.000Z',
        rowCount: 2,
        downloadUrl: '/api/reports/exports/job-1/download',
        errorMessage: null,
      }),
    });
    await expect(getReportExportStatus('job-1')).resolves.toMatchObject({
      status: 'completed',
      rowCount: 2,
    });

    client.get.mockResolvedValueOnce({
      data: new Blob(['csv']),
      headers: {
        'content-disposition': 'attachment; filename="report.csv"',
        'content-type': 'text/csv',
      },
    });
    const file = await downloadReportExport('job-1');
    expect(file.fileName).toBe('report.csv');
    expect(file.contentType).toBe('text/csv');
  });

  it('calls global and project search endpoints', async () => {
    const payload = {
      query: 'foo',
      normalizedQuery: 'foo',
      meta: { total: 0, page: 1, pageSize: 10 },
      projects: [],
      tasks: [],
      comments: [],
    };
    client.get.mockResolvedValue({ data: envelope(payload) });
    await search({ q: 'foo', type: 'task,project,comment', page: 1, limit: 10 });
    await searchProject(ID, { q: 'foo' });
    await searchProjectTasks(ID, { q: 'foo' });
    expect(client.get).toHaveBeenCalledWith('/search', {
      params: { q: 'foo', type: 'task,project,comment', page: 1, limit: 10 },
      signal: undefined,
    });
    expect(client.get).toHaveBeenCalledWith(`/projects/${ID}/search`, {
      params: { q: 'foo' },
      signal: undefined,
    });
    expect(client.get).toHaveBeenCalledWith(`/projects/${ID}/tasks/search`, {
      params: { q: 'foo' },
      signal: undefined,
    });
  });

  it('reads and updates settings with CSRF for writes', async () => {
    const settings = {
      scope: 'user',
      settings: {
        notifications: { emailEnabled: true, inAppEnabled: true, dueSoonReminders: false },
        theme: 'system',
        defaults: { taskView: 'list', pageSize: 20 },
      },
    };
    client.get.mockResolvedValueOnce({ data: envelope(settings) });
    client.patch.mockResolvedValueOnce({
      data: envelope({ ...settings, settings: { ...settings.settings, theme: 'dark' } }),
    });
    client.get.mockResolvedValueOnce({ data: envelope({ ...settings, scope: 'system' }) });
    client.patch.mockResolvedValueOnce({ data: envelope({ ...settings, scope: 'system' }) });

    await expect(getMySettings()).resolves.toMatchObject({ scope: 'user' });
    await expect(updateMySettings({ theme: 'dark' })).resolves.toMatchObject({
      settings: { theme: 'dark' },
    });
    await expect(getSystemSettings()).resolves.toMatchObject({ scope: 'system' });
    await expect(updateSystemSettings({ theme: 'light' })).resolves.toMatchObject({
      scope: 'system',
    });
    expect(ensureCsrfToken).toHaveBeenCalledTimes(2);
    expect(client.get).toHaveBeenNthCalledWith(1, '/settings/me', { signal: undefined });
    expect(client.get).toHaveBeenNthCalledWith(2, '/settings/system', { signal: undefined });
    expect(client.patch).toHaveBeenNthCalledWith(1, '/settings/me', { theme: 'dark' });
    expect(client.patch).toHaveBeenNthCalledWith(2, '/settings/system', { theme: 'light' });
  });

  it('surfaces a forbidden system settings response to the caller', async () => {
    client.get.mockRejectedValueOnce({ statusCode: 403 });
    await expect(getSystemSettings()).rejects.toMatchObject({ statusCode: 403 });
  });
});
