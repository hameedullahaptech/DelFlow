import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 3 browser coverage. Notification rows are produced through real app
 * actions and the local notification queue; any mail-like behaviour here is a
 * development/simulated inbox assertion. These tests never assert SMTP delivery.
 */
const PASSWORD = process.env.PHASE3_E2E_PASSWORD ?? 'Phase2Pass1!';
const USERS = {
  admin: 'admin@phase2.test',
  viewer: 'viewer@phase2.test',
} as const;
const RUN = Date.now().toString(36).slice(-6);

function unique(label: string): string {
  return `P3-${label}-${RUN}`;
}

async function login(page: Page, email: string): Promise<void> {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function logout(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

async function createProject(page: Page, name: string): Promise<string> {
  await page.goto('/projects', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Create project' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Name/).fill(name);
  await dialog.getByLabel('Description').fill('Created by the Phase 3 browser suite');
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByText('Project created').last()).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: name });
  const href = await row.getByRole('link', { name, exact: true }).getAttribute('href');
  expect(href).toBeTruthy();
  return (href as string).split('/').pop() as string;
}

async function addViewer(page: Page): Promise<void> {
  await page.getByLabel('Add a user').selectOption({ label: 'Viewer Tester (viewer@phase2.test)' });
  await page.getByLabel('Project role').selectOption('viewer');
  await page.getByRole('button', { name: 'Add member' }).click();
  await expect(page.getByText('Member added').last()).toBeVisible();
}

async function createTask(page: Page, title: string, assignViewer = false): Promise<string> {
  await page.getByRole('button', { name: 'New task' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Title/).fill(title);
  await dialog.getByLabel('Description').fill('Phase 3 browser workflow');
  if (assignViewer) await dialog.getByLabel('Assignee').selectOption({ label: 'Viewer Tester' });
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await expect(page.getByText('Task created').last()).toBeVisible();
  const link = page.getByRole('link', { name: title, exact: true });
  await expect(link).toBeVisible();
  const href = await link.getAttribute('href');
  expect(href).toBeTruthy();
  return (href as string).split('/').pop() as string;
}

async function notificationCount(page: Page, type: string): Promise<number> {
  const response = await page.request.get('/api/notifications', {
    params: { page: 1, pageSize: 20, type, unreadOnly: 'true' },
  });
  if (!response.ok()) return 0;
  const payload = (await response.json()) as {
    data?: { items?: unknown[] };
    items?: unknown[];
  };
  return (payload.data?.items ?? payload.items ?? []).length;
}

test('[simulated queue] notification center lists, marks, reads all, and deletes', async ({
  page,
}) => {
  await login(page, USERS.admin);
  const projectId = await createProject(page, unique('notify-scope'));
  await page.goto(`/projects/${projectId}`, { waitUntil: 'networkidle' });
  await addViewer(page);
  const title = unique('assigned-task');
  await createTask(page, title, true);
  await logout(page);

  await login(page, USERS.viewer);
  // The assignment notification is written by the local, simulated queue path.
  await expect
    .poll(async () => notificationCount(page, 'task_assigned'), {
      timeout: 30_000,
      message: 'The simulated notification queue must deliver a task_assigned notification',
    })
    .toBeGreaterThan(0);

  await page.goto('/notifications', { waitUntil: 'networkidle' });
  const item = page.locator('[data-testid="notification-item"]').filter({ hasText: title }).first();
  await expect(item).toBeVisible();
  await expect(item.getByText('Unread', { exact: true })).toBeVisible();
  await expect(item.getByText('Task Assigned')).toBeVisible();
  await expect(item.locator('time')).toHaveAttribute('title', /.+/);

  await item.getByRole('button', { name: /^Mark .+ as read$/ }).click();
  await expect(item.getByText('Read', { exact: true })).toBeVisible();
  await page.getByLabel('Notification type').selectOption('task_assigned');
  await page.getByLabel('Read status').selectOption('unread');
  await expect(
    page.locator('[data-testid="notification-item"]').filter({ hasText: title }),
  ).toHaveCount(0);

  await page.getByLabel('Notification type').selectOption('all');
  await page.getByLabel('Read status').selectOption('all');
  await expect(item).toBeVisible();
  await page.getByRole('button', { name: 'Read all' }).click();
  await expect(page.getByText('All notifications marked as read').last()).toBeVisible();
  await expect(
    page.locator('[data-testid="notification-item"]').getByText('Unread', { exact: true }),
  ).toHaveCount(0);

  await item.getByRole('button', { name: /^Delete .+$/ }).click();
  await page.getByRole('button', { name: 'Delete notification' }).click();
  await expect(
    page.locator('[data-testid="notification-item"]').filter({ hasText: title }),
  ).toHaveCount(0);
});

test('[simulated queue] dashboard shows real stats, charts, widgets and quick actions', async ({
  page,
}) => {
  await login(page, USERS.admin);
  const projectName = unique('dashboard-project');
  const projectId = await createProject(page, projectName);
  await page.goto(`/projects/${projectId}`, { waitUntil: 'networkidle' });
  await addViewer(page);
  const title = unique('dashboard-task');
  const taskId = await createTask(page, title);

  await page.goto(`/projects/${projectId}/tasks/${taskId}`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Edit task' }).click();
  const form = page.locator('form').filter({ has: page.locator('#edit-task-status') });
  await form.getByLabel('Status').selectOption('done');
  await page.getByRole('button', { name: 'Save task' }).click();
  await expect(page.getByText('Task updated').last()).toBeVisible();

  await page.goto('/dashboard', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Overview', level: 1 })).toBeVisible();

  await expect
    .poll(async () =>
      Number(
        (await page.getByTestId('stat-totalProjects').locator('p').first().textContent())?.trim() ??
          '0',
      ),
    )
    .toBeGreaterThan(0);
  await expect
    .poll(async () =>
      Number(
        (
          await page.getByTestId('stat-completedThisWeek').locator('p').first().textContent()
        )?.trim() ?? '0',
      ),
    )
    .toBeGreaterThan(0);
  await expect(page.getByTestId('stat-unreadNotifications')).toBeVisible();

  await expect(page.getByRole('img', { name: 'Task status distribution bar chart' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Task completion trend line chart' })).toBeVisible();

  await expect(
    page.getByRole('list', { name: 'Recent projects' }).getByRole('link', { name: projectName }),
  ).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Recent tasks' }).getByRole('link', { name: title }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();

  await expect(page.getByRole('link', { name: 'Browse projects' })).toHaveAttribute(
    'href',
    '/projects',
  );
  await expect(page.getByRole('link', { name: 'Open notification center' })).toHaveAttribute(
    'href',
    '/notifications',
  );
});
