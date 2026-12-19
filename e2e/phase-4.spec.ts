import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * Phase 4 browser journeys. The numbered test titles map one-to-one to the 20
 * journeys in docs/PHASE-4-INDEPENDENT-AUDIT-REPORT.md section 8. Tests run
 * against a disposable stack, using local storage and a separately running
 * worker for export completion. UI state is asserted wherever the journey is a
 * browser flow; direct BFF calls are used only for safe setup and authorization
 * negatives.
 */
const PASSWORD =
  process.env.PHASE4_E2E_PASSWORD ?? process.env.PHASE2_E2E_PASSWORD ?? 'Phase2Pass1!';
const ADMIN_EMAIL = process.env.PHASE4_E2E_ADMIN ?? 'admin@phase2.test';
const SECONDARY_PASSWORD = process.env.PHASE4_E2E_SECONDARY_PASSWORD ?? 'Phase4Pass1!';
const RUN = Date.now().toString(36).slice(-6);

type JsonValue = string | number | boolean | null | JsonObject | JsonValue[];
interface JsonObject {
  [key: string]: JsonValue;
}

interface ApiResult {
  status: number;
  json: JsonObject | null;
  text: string;
  headers: Record<string, string>;
}

interface ExportStatus {
  jobId: string;
  status: string;
  format: string;
  downloadUrl: string | null;
  rowCount: number | null;
  errorMessage?: string | null;
}

function unique(label: string): string {
  return `P4-${label}-${RUN}`;
}

function isoDate(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

async function login(page: Page, email = ADMIN_EMAIL, password = PASSWORD): Promise<void> {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function api(
  page: Page,
  path: string,
  method = 'GET',
  body?: JsonObject,
): Promise<ApiResult> {
  return page.evaluate(
    async ({ requestPath, requestMethod, requestBody }) => {
      let csrf = document.cookie
        .split('; ')
        .map((entry) => entry.trim())
        .find((entry) => entry.startsWith('delflow_csrf='))
        ?.slice('delflow_csrf='.length);
      if (!csrf && !['GET', 'HEAD'].includes(requestMethod)) {
        const csrfResponse = await fetch('/api/auth/csrf', { credentials: 'same-origin' });
        const csrfPayload = (await csrfResponse.json()) as { csrfToken?: string };
        csrf = csrfPayload.csrfToken;
      }
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (requestBody) headers['Content-Type'] = 'application/json';
      if (csrf && !['GET', 'HEAD'].includes(requestMethod)) headers['x-csrf-token'] = csrf;
      const url = requestPath.startsWith('/api/') ? requestPath : `/api${requestPath}`;
      const response = await fetch(url, {
        method: requestMethod,
        credentials: 'same-origin',
        headers,
        body: requestBody ? JSON.stringify(requestBody) : undefined,
      });
      const text = await response.text();
      let json: JsonObject | null = null;
      try {
        json = JSON.parse(text) as JsonObject;
      } catch {
        json = null;
      }
      return {
        status: response.status,
        json,
        text,
        headers: Object.fromEntries(response.headers.entries()),
      };
    },
    { requestPath: path, requestMethod: method, requestBody: body },
  );
}

function unwrap<T>(result: ApiResult): T {
  const data = result.json?.data;
  if (data === undefined || data === null) {
    throw new Error(`Expected an envelope in API response: ${result.text.slice(0, 200)}`);
  }
  return data as T;
}

async function setAuthPermissions(page: Page, permissions: string[]): Promise<void> {
  await page.route('**/api/auth/me', async (route) => {
    const response = await route.fetch();
    const payload = (await response.json()) as JsonObject;
    const data = payload.data;
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      data.permissions = permissions;
    }
    await route.fulfill({
      status: response.status(),
      contentType: 'application/json',
      body: JSON.stringify(payload),
    });
  });
}

async function createProject(page: Page, name: string): Promise<string> {
  await page.goto('/projects', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Create project' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Name/).fill(name);
  await dialog.getByLabel('Description').fill('Created by the Phase 4 browser suite');
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByText('Project created').last()).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: name });
  const href = await row.getByRole('link', { name, exact: true }).getAttribute('href');
  expect(href).toBeTruthy();
  return (href as string).split('/').pop() as string;
}

async function seedReportProject(
  page: Page,
  label: string,
): Promise<{
  projectId: string;
  token: string;
  completedTitle: string;
  overdueTitle: string;
  completedId: string;
  overdueId: string;
}> {
  const token = unique(label);
  const projectId = await createProject(page, `${token} project`);
  const completedTitle = `${token} completed`;
  const overdueTitle = `${token} overdue`;
  // Creation rejects past dates, so seed with today's date and then move the
  // deliberately overdue fixture into the past through the update endpoint.
  const completed = await api(page, `/projects/${projectId}/tasks`, 'POST', {
    title: completedTitle,
    description: token,
    status: 'done',
    priority: 'high',
    dueDate: isoDate(0),
  });
  expect(completed.status).toBe(201);
  const overdue = await api(page, `/projects/${projectId}/tasks`, 'POST', {
    title: overdueTitle,
    description: `${token} late`,
    status: 'todo',
    priority: 'high',
    dueDate: isoDate(0),
  });
  expect(overdue.status).toBe(201);
  const overdueId = unwrap<{ id: string }>(overdue).id;
  const aged = await api(page, `/tasks/${overdueId}`, 'PATCH', { dueDate: isoDate(-1) });
  expect(aged.status).toBe(200);
  return {
    projectId,
    token,
    completedTitle,
    overdueTitle,
    completedId: unwrap<{ id: string }>(completed).id,
    overdueId,
  };
}

async function requestExport(
  page: Page,
  projectId: string,
  format: 'csv' | 'pdf',
): Promise<ExportStatus> {
  await page.goto(`/projects/${projectId}/reports`, { waitUntil: 'networkidle' });
  const waiter = page.waitForResponse(
    (response) =>
      response.url().includes(`/api/projects/${projectId}/reports/export`) &&
      response.request().method() === 'POST',
  );
  if (format === 'pdf') await page.getByLabel('Export format').selectOption('pdf');
  await page.getByRole('button', { name: 'Request export' }).click();
  const response = await waiter;
  expect(response.status()).toBe(202);
  const payload = (await response.json()) as JsonObject;
  return payload.data as unknown as ExportStatus;
}

async function waitForExport(page: Page, jobId: string): Promise<ExportStatus[]> {
  const observed: ExportStatus[] = [];
  await expect
    .poll(
      async () => {
        const result = await api(page, `/api/reports/exports/${jobId}`);
        if (result.status !== 200) return 'missing';
        const status = unwrap<ExportStatus>(result);
        if (observed.at(-1)?.status !== status.status) observed.push(status);
        return status.status;
      },
      { timeout: 60_000 },
    )
    .toBe('completed');
  return observed;
}

async function createBrowserUser(
  browser: Browser,
  adminPage: Page,
  label: string,
  roleId?: string,
): Promise<{ context: BrowserContext; page: Page; email: string }> {
  const email = `${label.toLowerCase()}-${RUN}@phase4.test`.replace(/[^a-z0-9@.-]/g, '');
  const created = await api(adminPage, '/users', 'POST', {
    email,
    password: SECONDARY_PASSWORD,
    firstName: label,
    lastName: 'Tester',
    timezone: 'UTC',
  });
  expect(created.status).toBe(201);
  const userId = unwrap<{ id: string }>(created).id;
  if (roleId) {
    const assigned = await api(adminPage, `/roles/${roleId}/assign/${userId}`, 'POST', {});
    expect([200, 201]).toContain(assigned.status);
  }
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, email, SECONDARY_PASSWORD);
  return { context, page, email };
}

test.describe('Reports journeys', () => {
  test('[01] Open project Reports page', async ({ page }) => {
    await login(page);
    const { projectId } = await seedReportProject(page, 'reports-open');
    const summary = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/projects/${projectId}/reports/summary`) &&
        response.request().method() === 'GET',
    );
    await page.goto(`/projects/${projectId}/reports`, { waitUntil: 'networkidle' });
    expect((await summary).status()).toBe(200);
    await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/reports$`));
    await expect(page.getByRole('heading', { name: 'Reports', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Summary stats' })).toBeVisible();
  });

  test('[02] Load report summary', async ({ page }) => {
    await login(page);
    const { projectId } = await seedReportProject(page, 'reports-summary');
    await page.goto(`/projects/${projectId}/reports`, { waitUntil: 'networkidle' });
    const response = await api(page, `/projects/${projectId}/reports/summary`);
    expect(response.status).toBe(200);
    const summary = unwrap<{ totals: Record<string, number> }>(response);
    const region = page.getByRole('region', { name: 'Summary stats' });
    const expected: Array<[string, string | number]> = [
      ['Tasks', summary.totals.tasks],
      ['Completed', summary.totals.completed],
      ['Open', summary.totals.open],
      ['Overdue', summary.totals.overdue],
      ['Completion rate', `${summary.totals.completionRate}%`],
    ];
    for (const [label, value] of expected) {
      const metric = region.getByText(label, { exact: true }).locator('..');
      await expect(metric.getByText(String(value), { exact: true })).toBeVisible();
    }
  });

  test('[03] Display completion chart and burndown', async ({ page }) => {
    await login(page);
    const { projectId } = await seedReportProject(page, 'reports-charts');
    await page.goto(`/projects/${projectId}/reports`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('img', { name: 'Task completion over time chart' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Burndown chart' })).toBeVisible();
    const summary = unwrap<{ completionOverTime: unknown[]; burndown: unknown[] }>(
      await api(page, `/projects/${projectId}/reports/summary`),
    );
    expect(summary.completionOverTime.length).toBeGreaterThan(0);
    expect(summary.burndown.length).toBeGreaterThan(0);
  });

  test('[04] Display workload and overdue metrics', async ({ page }) => {
    await login(page);
    const { projectId, overdueTitle } = await seedReportProject(page, 'reports-workload');
    await page.goto(`/projects/${projectId}/reports`, { waitUntil: 'networkidle' });
    await expect(page.getByRole('img', { name: 'Workload per member chart' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Workload table' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Overdue tasks' })).toContainText(overdueTitle);
  });

  test('[05] Request CSV export', async ({ page }) => {
    await login(page);
    const { projectId, token } = await seedReportProject(page, 'reports-csv');
    const job = await requestExport(page, projectId, 'csv');
    expect(job).toMatchObject({
      status: 'waiting',
      format: 'csv',
      downloadUrl: null,
    });
    await expect(page.getByText('Export requested').last()).toBeVisible();
    await expect(page.getByText(token, { exact: false }).first()).toBeVisible();
  });

  test('[06] Request PDF export', async ({ page }) => {
    await login(page);
    const { projectId } = await seedReportProject(page, 'reports-pdf');
    const job = await requestExport(page, projectId, 'pdf');
    expect(job.format).toBe('pdf');
    expect(job.jobId).toBeTruthy();
    await waitForExport(page, job.jobId);
    const download = await api(page, `/api/reports/exports/${job.jobId}/download`);
    expect(download.status).toBe(200);
    expect(download.text.startsWith('%PDF-')).toBe(true);
  });

  test('[07] Poll export status', async ({ page }) => {
    await login(page);
    const { projectId } = await seedReportProject(page, 'reports-poll');
    await page.goto(`/projects/${projectId}/reports`, { waitUntil: 'networkidle' });
    const statuses: string[] = [];
    page.on('response', (response) => {
      if (
        response.url().includes('/api/reports/exports/') &&
        !response.url().includes('/download') &&
        response.request().method() === 'GET' &&
        response.status() === 200
      ) {
        void response.json().then((payload: JsonObject) => {
          const status = payload.data;
          if (status && typeof status === 'object' && 'status' in status) {
            statuses.push(String(status.status));
          }
        });
      }
    });
    await page.getByRole('button', { name: 'Request export' }).click();
    const statusBlock = page.locator('[aria-live="polite"]').filter({ hasText: 'Job:' });
    await expect(statusBlock).toContainText(/Status:\s*completed/, { timeout: 60_000 });
    // A fast worker can finish before the first poll returns, so assert that
    // the UI queried the status endpoint at least once and observed completion.
    await expect.poll(() => statuses.length).toBeGreaterThanOrEqual(1);
    await expect.poll(() => statuses.includes('completed'), { timeout: 60_000 }).toBe(true);
  });

  test('[08] Download completed export as authorized requester', async ({ page }) => {
    await login(page);
    const { projectId, token } = await seedReportProject(page, 'reports-download');
    const job = await requestExport(page, projectId, 'csv');
    await waitForExport(page, job.jobId);
    const waiter = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/reports/exports/${job.jobId}/download`) &&
        response.request().method() === 'GET',
    );
    await expect(page.getByRole('button', { name: 'Download' })).toBeEnabled();
    await page.getByRole('button', { name: 'Download' }).click();
    const response = await waiter;
    expect(response.status()).toBe(200);
    expect(response.headers()['content-disposition']).toContain('attachment; filename=');
    expect(await response.text()).toContain(token);
  });

  test('[09] Confirm another user cannot download that export', async ({ browser, page }) => {
    await login(page);
    const { projectId } = await seedReportProject(page, 'reports-outsider');
    const job = await requestExport(page, projectId, 'csv');
    await waitForExport(page, job.jobId);
    const outsider = await createBrowserUser(browser, page, 'ReportOutsider');
    try {
      const denied = await api(outsider.page, `/api/reports/exports/${job.jobId}/download`);
      expect(denied.status).toBe(404);
      const status = await api(outsider.page, `/api/reports/exports/${job.jobId}`);
      expect(status.status).toBe(404);
    } finally {
      await outsider.context.close();
    }
  });
});

test.describe('Search journeys', () => {
  test('[10] Open global search', async ({ page }) => {
    await login(page);
    const requests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/search?')) requests.push(request.url());
    });
    await page.getByRole('button', { name: 'Open global search' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Search' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Global search')).toBeFocused();
    await expect(dialog).toContainText('Search projects, tasks, and comments.');
    expect(requests).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('[11] Search project results', async ({ page }) => {
    await login(page);
    const name = unique('search-project-result');
    const projectId = await createProject(page, name);
    await page.getByRole('button', { name: 'Open global search' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Search' });
    const waiter = page.waitForResponse(
      (response) =>
        response.url().includes('/api/search?') && response.request().method() === 'GET',
    );
    await dialog.getByLabel('Global search').fill(name);
    const response = await waiter;
    expect(response.status()).toBe(200);
    const payload = (await response.json()) as JsonObject;
    const data = payload.data as { projects: Array<{ id: string; name: string }> };
    expect(data.projects.some((project) => project.id === projectId && project.name === name)).toBe(
      true,
    );
    await expect(dialog.getByRole('region', { name: 'Projects' })).toBeVisible();
    await expect(dialog.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  });

  test('[12] Search task results', async ({ page }) => {
    await login(page);
    const { token, completedTitle } = await seedReportProject(page, 'search-task');
    await page.getByRole('button', { name: 'Open global search' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Search' });
    const waiter = page.waitForResponse(
      (response) =>
        response.url().includes('/api/search?') && response.request().method() === 'GET',
    );
    await dialog.getByLabel('Global search').fill(token);
    const response = await waiter;
    expect(response.status()).toBe(200);
    const data = (await response.json()).data as { tasks: Array<{ title: string }> };
    expect(data.tasks.some((task) => task.title === completedTitle)).toBe(true);
    await expect(dialog.getByRole('region', { name: 'Tasks' })).toBeVisible();
    await expect(dialog.getByRole('link', { name: new RegExp(completedTitle) })).toBeVisible();
  });

  test('[13] Search comment results', async ({ page }) => {
    await login(page);
    const { token, completedId } = await seedReportProject(page, 'search-comment');
    const commentToken = `${token}-comment-token`;
    const created = await api(page, `/tasks/${completedId}/comments`, 'POST', {
      content: commentToken,
    });
    expect(created.status).toBe(201);

    await page.getByRole('button', { name: 'Open global search' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Search' });
    const waiter = page.waitForResponse(
      (response) =>
        response.url().includes('/api/search?') && response.request().method() === 'GET',
    );
    await dialog.getByLabel('Global search').fill(commentToken);
    const response = await waiter;
    const data = (await response.json()).data as { comments: Array<{ preview: string }> };
    expect(data.comments.some((comment) => comment.preview.includes(commentToken))).toBe(true);
    await expect(dialog.getByRole('region', { name: 'Comments' })).toBeVisible();
    await expect(dialog.getByRole('link', { name: new RegExp(commentToken) })).toBeVisible();
  });

  test('[14] Use project-scoped search', async ({ page }) => {
    await login(page);
    const name = unique('scoped-project');
    const projectId = await createProject(page, name);
    await page.goto('/projects', { waitUntil: 'networkidle' });
    const uiWaiter = page.waitForResponse(
      (response) =>
        response.url().includes('/api/search?') && response.request().method() === 'GET',
    );
    await page.getByLabel('Search projects').fill(name);
    await page.getByRole('button', { name: 'Submit search' }).click();
    const uiResponse = await uiWaiter;
    expect(uiResponse.status()).toBe(200);
    expect(uiResponse.url()).toContain('type=project');
    expect(uiResponse.url()).toContain('limit=50');

    const dedicated = await api(
      page,
      `/projects/${projectId}/search?q=${encodeURIComponent(name)}`,
    );
    expect(dedicated.status).toBe(200);
    const data = unwrap<{ projects: Array<{ name: string }> }>(dedicated);
    expect(data.projects.some((project) => project.name === name)).toBe(true);
  });

  test('[15] Use task quick filter', async ({ page }) => {
    await login(page);
    const { projectId, token, overdueTitle } = await seedReportProject(page, 'task-filter');
    await page.goto(`/projects/${projectId}`, { waitUntil: 'networkidle' });
    const waiter = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/projects/${projectId}/tasks/search?`) &&
        response.request().method() === 'GET',
    );
    await page.getByLabel('Search tasks').fill(token);
    await page.getByRole('button', { name: 'Submit task search' }).click();
    const response = await waiter;
    expect(response.status()).toBe(200);
    const data = (await response.json()).data as { tasks: Array<{ title: string }> };
    expect(data.tasks.some((task) => task.title === overdueTitle)).toBe(true);
    await expect(page.getByText(overdueTitle)).toBeVisible();
  });
});

test.describe('Settings journeys', () => {
  test('[16] Open Settings', async ({ page }) => {
    await login(page);
    const waiter = page.waitForResponse(
      (response) =>
        response.url().includes('/api/settings/me') && response.request().method() === 'GET',
    );
    await page.goto('/settings', { waitUntil: 'networkidle' });
    expect((await waiter).status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'User' })).toBeVisible();
  });

  test('[17] Update notification preferences', async ({ page }) => {
    await login(page);
    await page.goto('/settings', { waitUntil: 'networkidle' });
    const email = page.getByLabel('Email notifications enabled');
    const inApp = page.getByLabel('In-app notifications enabled');
    const dueSoon = page.getByLabel('Due soon reminders');
    await email.setChecked(false);
    await inApp.setChecked(true);
    await dueSoon.setChecked(false);
    const waiter = page.waitForResponse(
      (response) =>
        response.url().includes('/api/settings/me') && response.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'Save settings' }).first().click();
    const response = await waiter;
    expect(response.status()).toBe(200);
    const settings = (await response.json()).data as {
      settings: { notifications: Record<string, boolean> };
    };
    expect(settings.settings.notifications).toMatchObject({
      emailEnabled: false,
      inAppEnabled: true,
      dueSoonReminders: false,
    });
    await expect(page.getByText('Settings saved').last()).toBeVisible();
  });

  test('[18] Update theme preference', async ({ page }) => {
    await login(page);
    await page.goto('/settings', { waitUntil: 'networkidle' });
    await page.getByLabel('Theme').first().selectOption('dark');
    const waiter = page.waitForResponse(
      (response) =>
        response.url().includes('/api/settings/me') && response.request().method() === 'PATCH',
    );
    await page.getByRole('button', { name: 'Save settings' }).first().click();
    const response = await waiter;
    expect(response.status()).toBe(200);
    expect((await response.json()).data.settings.theme).toBe('dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByText('Settings saved').last()).toBeVisible();
  });

  test('[19] Reload and verify persisted preferences', async ({ page }) => {
    await login(page);
    await page.goto('/settings', { waitUntil: 'networkidle' });
    await page.getByLabel('Theme').first().selectOption('dark');
    await page.getByLabel('Default task view').first().selectOption('board');
    await page.getByLabel('Default page size').first().selectOption('100');
    await page.getByLabel('Email notifications enabled').setChecked(false);
    await page.getByLabel('In-app notifications enabled').setChecked(true);
    await page.getByLabel('Due soon reminders').setChecked(false);
    await page.getByRole('button', { name: 'Save settings' }).first().click();
    await expect(page.getByText('Settings saved').last()).toBeVisible();

    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.getByLabel('Theme').first()).toHaveValue('dark');
    await expect(page.getByLabel('Default task view').first()).toHaveValue('board');
    await expect(page.getByLabel('Default page size').first()).toHaveValue('100');
    await expect(page.getByLabel('Email notifications enabled')).not.toBeChecked();
    await expect(page.getByLabel('In-app notifications enabled')).toBeChecked();
    await expect(page.getByLabel('Due soon reminders')).not.toBeChecked();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('[20] System settings controls hidden and protected for unauthorized users', async ({
    browser,
    page,
  }) => {
    await login(page);
    const role = await api(page, '/roles', 'POST', {
      name: `p4_update_only_${RUN}`.toLowerCase(),
      description: 'Phase 4 browser authorization negative',
      permissionKeys: ['settings:update'],
    });
    expect(role.status).toBe(201);
    const roleId = unwrap<{ id: string }>(role).id;
    const unauthorized = [
      await createBrowserUser(browser, page, 'SettingsNone'),
      await createBrowserUser(browser, page, 'SettingsUpdateOnly', roleId),
    ];

    try {
      for (const user of unauthorized) {
        const systemGets: string[] = [];
        user.page.on('request', (request) => {
          if (request.url().includes('/api/settings/system') && request.method() === 'GET') {
            systemGets.push(request.url());
          }
        });
        await user.page.goto('/settings', { waitUntil: 'networkidle' });
        await expect(user.page.getByRole('tab', { name: 'System' })).toHaveCount(0);
        expect(systemGets).toEqual([]);
        const denied = await api(user.page, '/api/settings/system');
        expect(denied.status).toBe(403);
      }

      await setAuthPermissions(page, ['settings:read', 'settings:update']);
      await page.goto('/settings', { waitUntil: 'networkidle' });
      await expect(page.getByRole('tab', { name: 'System' })).toBeVisible();
      const allowed = await api(page, '/api/settings/system');
      expect(allowed.status).toBe(200);
      expect(unwrap<{ scope: string }>(allowed).scope).toBe('system');
    } finally {
      for (const user of unauthorized) await user.context.close();
    }
  });
});
