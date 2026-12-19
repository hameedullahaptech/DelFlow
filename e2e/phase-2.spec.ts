import { expect, test, type Page } from '@playwright/test';

const PASSWORD = process.env.PHASE2_E2E_PASSWORD ?? 'Phase2Pass1!';
const USERS = {
  admin: 'admin@phase2.test',
  viewer: 'viewer@phase2.test',
  outsider: 'outsider@phase2.test',
} as const;
const RUN = Date.now().toString(36).slice(-6);

function unique(label: string): string {
  return `P2-${label}-${RUN}`;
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

async function openProjects(page: Page): Promise<void> {
  const link = page.getByRole('link', { name: 'Projects', exact: true });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await link.click();
    try {
      await expect(page).toHaveURL(/\/projects$/, { timeout: 5_000 });
      break;
    } catch (error) {
      if (attempt === 1) throw error;
      await page.waitForLoadState('networkidle');
    }
  }
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
}

async function createProject(page: Page, name: string): Promise<string> {
  await openProjects(page);
  await page.getByRole('button', { name: 'Create project' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Name/).fill(name);
  await dialog.getByLabel('Description').fill('Created by the Phase 2 browser suite');
  await dialog.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByText('Project created').last()).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toBeVisible();
  const href = await row.getByRole('link', { name, exact: true }).getAttribute('href');
  expect(href).toBeTruthy();
  return (href as string).split('/').pop() as string;
}

async function openProject(page: Page, projectId: string): Promise<void> {
  await page.goto(`/projects/${projectId}`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

async function createTask(
  page: Page,
  title: string,
  options: { status?: string; priority?: string; dueDate?: string } = {},
): Promise<string> {
  await page.getByRole('button', { name: 'New task' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Title/).fill(title);
  await dialog.getByLabel('Description').fill('Phase 2 browser workflow');
  if (options.status) await dialog.getByLabel('Status').selectOption(options.status);
  if (options.priority) await dialog.getByLabel('Priority').selectOption(options.priority);
  if (options.dueDate) await dialog.getByLabel('Due date').fill(options.dueDate);
  await dialog.getByRole('button', { name: 'Create task' }).click();
  await expect(page.getByText('Task created').last()).toBeVisible();
  const link = page.getByRole('link', { name: title, exact: true });
  await expect(link).toBeVisible();
  const href = await link.getAttribute('href');
  return (href as string).split('/').pop() as string;
}

async function addViewer(page: Page): Promise<void> {
  await page.getByLabel('Add a user').selectOption({ label: 'Viewer Tester (viewer@phase2.test)' });
  await page.getByLabel('Project role').selectOption('viewer');
  await page.getByRole('button', { name: 'Add member' }).click();
  await expect(page.getByText('Member added').last()).toBeVisible();
  await expect(page.getByText('viewer@phase2.test', { exact: true })).toBeVisible();
}

test('unauthenticated visitors cannot open the protected projects area', async ({ page }) => {
  await page.goto('/projects', { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('an authorized user signs in and reaches projects through navigation', async ({ page }) => {
  await login(page, USERS.admin);
  await openProjects(page);
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible();
  await expect(page.getByText('Phase 3 · Engagement & insights')).toBeVisible();
});

test('an owner creates a project and sees the owner membership', async ({ page }) => {
  await login(page, USERS.admin);
  const name = unique('create-project');
  const id = await createProject(page, name);
  await openProject(page, id);
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await expect(page.getByText('Your role: owner')).toBeVisible();
  await expect(page.getByText('admin@phase2.test', { exact: true })).toBeVisible();
});

test('an owner edits project details and archives the project', async ({ page }) => {
  await login(page, USERS.admin);
  const name = unique('edit-archive');
  const id = await createProject(page, name);
  await openProject(page, id);

  await page.goto('/projects', { waitUntil: 'networkidle' });
  const row = page.getByRole('row').filter({ hasText: name });
  await row.getByRole('button', { name: 'Edit' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Name/).fill(`${name} edited`);
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Project updated').last()).toBeVisible();

  await openProject(page, id);
  await expect(page.getByRole('heading', { name: `${name} edited` })).toBeVisible();
  await page.getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByText('Project status updated').last()).toBeVisible();
  await expect(page.getByText('archived', { exact: true }).first()).toBeVisible();
});

test('an owner adds a member and changes that member project role', async ({ page }) => {
  await login(page, USERS.admin);
  const id = await createProject(page, unique('members-role'));
  await openProject(page, id);
  await addViewer(page);

  await page.getByLabel('Role for viewer@phase2.test').selectOption('contributor');
  await expect(page.getByLabel('Role for viewer@phase2.test')).toHaveValue('contributor');
});

test('an owner removes a member and access is revoked', async ({ page }) => {
  await login(page, USERS.admin);
  const id = await createProject(page, unique('remove-member'));
  await openProject(page, id);
  await addViewer(page);

  const memberRow = page.getByText('viewer@phase2.test', { exact: true }).locator('xpath=../..');
  await memberRow.getByRole('button', { name: 'Remove' }).click();
  await page.getByRole('button', { name: 'Remove member' }).click();
  await expect(page.getByText('Member removed').last()).toBeVisible();
  await expect(page.getByText('viewer@phase2.test', { exact: true })).toHaveCount(0);

  await logout(page);
  await login(page, USERS.viewer);
  await page.goto(`/projects/${id}`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('alert')).toBeVisible();
});

test('an owner creates a task with status, priority, assignee and due date', async ({ page }) => {
  await login(page, USERS.admin);
  const id = await createProject(page, unique('create-task'));
  await openProject(page, id);
  await addViewer(page);

  await page.getByRole('button', { name: 'New task' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Title/).fill('Browser task with every field');
  await dialog.getByLabel('Status').selectOption('in_progress');
  await dialog.getByLabel('Priority').selectOption('urgent');
  await dialog.getByLabel('Assignee').selectOption({ label: 'Viewer Tester' });
  await dialog.getByLabel('Due date').fill('2026-12-31');
  await dialog.getByRole('button', { name: 'Create task' }).click();

  const link = page.getByRole('link', { name: 'Browser task with every field', exact: true });
  await expect(link).toBeVisible();
  const href = await link.getAttribute('href');
  expect(href).toMatch(new RegExp(`/projects/${id}/tasks/`));
  // Navigate through the generated task link; a toast/refetch race can cancel client-side routing.
  await page.goto(href as string, { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(new RegExp(`/projects/${id}/tasks/`));
  await expect(page.getByRole('heading', { name: 'Browser task with every field' })).toBeVisible();
  await expect(page.getByText('In Progress', { exact: true })).toBeVisible();
  await expect(page.getByText('Urgent', { exact: true })).toBeVisible();
  await expect(page.getByText('Viewer', { exact: true })).toBeVisible();
});

test('task list filters, sorting and pagination controls respond to user input', async ({
  page,
}) => {
  await login(page, USERS.admin);
  const id = await createProject(page, unique('task-filters'));
  await openProject(page, id);
  await createTask(page, 'Filter me todo', {
    status: 'todo',
    priority: 'high',
    dueDate: '2026-12-01',
  });
  await createTask(page, 'Filter me done', { status: 'done', priority: 'low' });

  await page.getByLabel('Status').selectOption('done');
  await expect(page.getByRole('link', { name: 'Filter me done', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Filter me todo', exact: true })).toHaveCount(0);

  await page.getByLabel('Priority').selectOption('high');
  await expect(page.getByText('No tasks')).toBeVisible();
  await page.getByLabel('Priority').selectOption('all');
  await page.getByLabel('Status').selectOption('all');

  await page.getByLabel('Sort by').selectOption('dueDate');
  await page.getByLabel('Order').selectOption('asc');
  await expect(page.getByText(/Page 1 of 1/)).toBeVisible();
});

test('a task status can be changed from the Kanban board', async ({ page }) => {
  await login(page, USERS.admin);
  const id = await createProject(page, unique('kanban'));
  await openProject(page, id);
  await createTask(page, 'Move me across the board');
  await page.getByLabel('Task view').selectOption('board');

  const statusSelect = page.getByLabel('Status for Move me across the board');
  await expect(statusSelect).toBeVisible();
  await statusSelect.selectOption('done');
  await expect(statusSelect).toHaveValue('done');
  await expect(page.getByLabel('Done tasks').getByText('Move me across the board')).toBeVisible();
});

test('task details can be edited including priority and due date', async ({ page }) => {
  await login(page, USERS.admin);
  const id = await createProject(page, unique('edit-task'));
  await openProject(page, id);
  const taskId = await createTask(page, 'Edit my details');
  await page.goto(`/projects/${id}/tasks/${taskId}`, { waitUntil: 'networkidle' });

  await page.getByRole('button', { name: 'Edit task' }).click();
  const form = page.locator('form').filter({ has: page.locator('#edit-task-status') });
  await form.getByLabel('Status').selectOption('in_review');
  await form.getByLabel('Priority').selectOption('high');
  await form.getByLabel('Due date').fill('2026-12-24');
  await page.getByRole('button', { name: 'Save task' }).click();
  await expect(page.getByText('Task updated').last()).toBeVisible();
  await expect(page.getByText('In Review')).toBeVisible();
  await expect(page.getByText('High')).toBeVisible();
});

test('comments support mentions, editing and soft deletion', async ({ page }) => {
  await login(page, USERS.admin);
  const id = await createProject(page, unique('comments'));
  await openProject(page, id);
  await addViewer(page);
  const taskId = await createTask(page, 'Discuss this task');
  await page.goto(`/projects/${id}/tasks/${taskId}`, { waitUntil: 'networkidle' });

  await page.getByLabel('Insert a mention').selectOption({ label: 'Viewer Tester' });
  await page.getByLabel('Add a comment').fill('Please review this with');
  await page.getByRole('button', { name: 'Post comment' }).click();
  const comment = page.getByLabel('Comment').filter({ hasText: 'Please review this with' });
  await expect(comment).toBeVisible();

  await comment.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Edit comment').fill('Please review this urgently');
  await page.getByRole('button', { name: 'Save comment' }).click();
  await expect(
    page.getByLabel('Comment').filter({ hasText: 'Please review this urgently' }),
  ).toBeVisible();

  await page
    .getByLabel('Comment')
    .filter({ hasText: 'Please review this urgently' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await page.getByRole('button', { name: 'Delete comment' }).click();
  await expect(
    page.getByLabel('Comment').filter({ hasText: 'Please review this urgently' }),
  ).toHaveCount(0);
});

test('multiple attachments upload, download and soft-delete', async ({ page }) => {
  await login(page, USERS.admin);
  const id = await createProject(page, unique('attachments'));
  await openProject(page, id);
  const taskId = await createTask(page, 'Files for review');
  await page.goto(`/projects/${id}/tasks/${taskId}`, { waitUntil: 'networkidle' });

  await page.getByLabel('Choose files').setInputFiles([
    {
      name: 'browser-one.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7 first file'),
    },
    {
      name: 'browser-two.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.7 second file'),
    },
  ]);
  await page.getByRole('button', { name: 'Upload' }).click();
  await expect(page.getByText('Files uploaded').last()).toBeVisible();
  await expect(page.getByText('browser-one.pdf')).toBeVisible();
  await expect(page.getByText('browser-two.pdf')).toBeVisible();

  const fileRow = page.locator('li').filter({ hasText: 'browser-one.pdf' });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    fileRow.getByRole('button', { name: 'Download' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('browser-one.pdf');

  await fileRow.getByRole('button', { name: 'Delete browser-one.pdf' }).click();
  await page.getByRole('button', { name: 'Delete attachment' }).click();
  await expect(page.getByText('browser-one.pdf')).toHaveCount(0);
  await expect(page.getByText('browser-two.pdf')).toBeVisible();
});

test('a project viewer cannot see mutation controls', async ({ page }) => {
  await login(page, USERS.admin);
  const id = await createProject(page, unique('viewer-readonly'));
  await openProject(page, id);
  await addViewer(page);
  const taskId = await createTask(page, 'Viewer can read this');
  await logout(page);

  await login(page, USERS.viewer);
  await openProject(page, id);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New task' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Archive' })).toHaveCount(0);
  await expect(page.getByLabel('Add a user')).toHaveCount(0);

  await page.goto(`/projects/${id}/tasks/${taskId}`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Viewer can read this' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit task' })).toHaveCount(0);
});

test('an outsider receives an authorization error for a private project', async ({ page }) => {
  await login(page, USERS.admin);
  const id = await createProject(page, unique('outsider'));
  await logout(page);

  await login(page, USERS.outsider);
  await page.goto(`/projects/${id}`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText('Unable to load this content')).toBeVisible();
});

test('an owner deletes a task and the task disappears from the list', async ({ page }) => {
  await login(page, USERS.admin);
  const id = await createProject(page, unique('delete-task'));
  await openProject(page, id);
  const taskId = await createTask(page, 'Delete this task');
  await page.goto(`/projects/${id}/tasks/${taskId}`, { waitUntil: 'networkidle' });

  await page.getByRole('button', { name: 'Delete', exact: true }).first().click();
  await page.getByRole('button', { name: 'Delete task' }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${id}$`));
  await expect(page.getByRole('link', { name: 'Delete this task', exact: true })).toHaveCount(0);
});

test('an owner deletes a project and returns to the projects list', async ({ page }) => {
  await login(page, USERS.admin);
  const name = unique('delete-project');
  const id = await createProject(page, name);
  await openProject(page, id);
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete project' }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole('row').filter({ hasText: name })).toHaveCount(0);
});
