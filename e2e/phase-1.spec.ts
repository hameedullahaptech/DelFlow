import { existsSync, readFileSync } from 'node:fs';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

function loadRootEnv(): void {
  if (!existsSync('.env')) return;
  const contents = readFileSync('.env', 'utf8');
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf('=');
    if (separator < 0) continue;
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed
      .slice(separator + 1)
      .trim()
      .replace(/^['"]|['"]$/g, '');
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

loadRootEnv();

function env(...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = process.env[key];
    if (value) return value;
  }
  return undefined;
}

function clearSessionCookies(context: APIRequestContext, baseURL: string): Promise<void> {
  const url = new URL(baseURL);
  return context.clearCookies({ domain: url.hostname });
}

interface Credentials {
  email: string;
  password: string;
}

const configuredAdmin: Credentials = {
  email:
    env('E2E_ADMIN_EMAIL', 'BOOTSTRAP_ADMIN_EMAIL', 'ADMIN_EMAIL', 'SEED_ADMIN_EMAIL') ??
    'admin@delflow.test',
  password:
    env(
      'E2E_ADMIN_PASSWORD',
      'BOOTSTRAP_ADMIN_PASSWORD',
      'ADMIN_PASSWORD',
      'SEED_ADMIN_PASSWORD',
    ) ?? 'Admin123!',
};

const adminCandidates: Credentials[] = [
  configuredAdmin,
  { email: 'admin@delflow.test', password: 'Admin123!' },
  { email: 'admin@delflow.local', password: 'Admin123!' },
  { email: 'admin@phase1.test', password: 'AdminPass1!' },
];

const suffix = Date.now().toString().slice(-8);

async function visit(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: 'networkidle' });
}

async function login(page: Page, credentials: Credentials): Promise<void> {
  await visit(page, '/login');
  await page.getByLabel('Email').fill(credentials.email);
  await page.getByLabel('Password').fill(credentials.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function loginAdmin(page: Page): Promise<Credentials> {
  let lastError: unknown;
  for (const credentials of adminCandidates) {
    try {
      await login(page, credentials);
      return credentials;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error('Unable to sign in as the bootstrap admin.');
}

async function logout(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

async function createUser(
  page: Page,
  user: Credentials & { firstName: string; lastName: string },
): Promise<void> {
  await visit(page, '/users');
  await page.getByRole('button', { name: 'Create user' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('First name').fill(user.firstName);
  await dialog.getByLabel('Last name').fill(user.lastName);
  await dialog.getByLabel('Email').fill(user.email);
  await dialog.getByLabel('Temporary password').fill(user.password);
  await dialog.getByRole('button', { name: 'Create user' }).click();
  await expect(page.getByText('User created')).toBeVisible();
}

async function csrfToken(page: Page): Promise<string> {
  const response = await page.request.get('/api/auth/csrf');
  expect(response.ok()).toBeTruthy();
  const payload = (await response.json()) as { csrfToken?: string };
  expect(payload.csrfToken).toBeTruthy();
  return payload.csrfToken as string;
}

async function devInboxResetToken(request: APIRequestContext, email: string): Promise<string> {
  const base = (
    env('E2E_API_URL', 'NEXT_PUBLIC_API_URL') ?? 'http://127.0.0.1:4000/api/v1'
  ).replace(/\/$/, '');
  let response = await request.get(`${base}/email/dev-messages/latest`, { params: { email } });
  await expect
    .poll(
      async () => {
        response = await request.get(`${base}/email/dev-messages/latest`, { params: { email } });
        return response.status();
      },
      {
        message:
          'Development inbox must be enabled and the reset job processed (set E2E_SKIP_DEV_INBOX=1 to disable this journey)',
        timeout: 15_000,
      },
    )
    .toBe(200);
  const payload = (await response.json()) as {
    data?: { resetUrl?: string };
    resetUrl?: string;
  };
  const resetUrl = payload.data?.resetUrl ?? payload.resetUrl;
  expect(resetUrl, 'The captured reset email must contain a reset URL').toBeTruthy();
  const token = new URL(resetUrl as string).searchParams.get('token');
  expect(token, 'The reset URL must contain a token').toBeTruthy();
  return token as string;
}

test('unauthenticated protected routes redirect to login', async ({ page }) => {
  await visit(page, '/users');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
});

test('bootstrap admin signs in and can view users and profile', async ({ page }) => {
  const admin = await loginAdmin(page);

  await visit(page, '/users');
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Users' })).toBeVisible();

  await visit(page, '/profile');
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue(admin.email);
});

test('admin creates a custom role, assigns member role to a user, and lists roles', async ({
  page,
}) => {
  await loginAdmin(page);
  const member: Credentials & { firstName: string; lastName: string } = {
    email: `e2e-member-${suffix}@delflow.test`,
    password: 'Member123!',
    firstName: 'E2E',
    lastName: `Member ${suffix}`,
  };
  await createUser(page, member);

  const roleName = `e2e_viewer_${suffix}`;
  await visit(page, '/roles');
  await page.getByRole('button', { name: 'Create role' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Name/).fill(roleName);
  await dialog.getByRole('checkbox', { name: /users:read/ }).check();
  await dialog.getByRole('button', { name: 'Create role' }).click();
  await expect(page.getByText('Role created')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Roles' }).getByText(roleName)).toBeVisible();

  const memberRow = page.getByRole('row').filter({ hasText: 'member' }).first();
  await memberRow.getByRole('button', { name: 'Assign member to user' }).click();
  const assignDialog = page.getByRole('dialog');
  await assignDialog
    .getByLabel('Select user')
    .selectOption({ label: `${member.firstName} ${member.lastName} (${member.email})` });
  await assignDialog.getByRole('button', { name: 'Assign role' }).click();
  await expect(page.getByText('Role assigned')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('table', { name: 'Roles' }).getByText(roleName)).toBeVisible();
  await expect(page.getByRole('table', { name: 'Roles' })).toBeVisible();
});

test('[dev-inbox] forgot password, reset, and sign in with the new password', async ({
  page,
  request,
}) => {
  test.skip(
    process.env.E2E_SKIP_DEV_INBOX === '1',
    'Development inbox journey explicitly disabled via E2E_SKIP_DEV_INBOX=1',
  );
  await loginAdmin(page);
  const user: Credentials & { firstName: string; lastName: string } = {
    email: `e2e-reset-${suffix}@delflow.test`,
    password: 'ResetMe123!',
    firstName: 'E2E',
    lastName: `Reset ${suffix}`,
  };
  await createUser(page, user);
  await logout(page);

  const token = await csrfToken(page);
  const forgot = await page.request.post('/api/auth/forgot-password', {
    headers: { 'x-csrf-token': token },
    data: { email: user.email },
  });
  expect(forgot.status(), 'forgot-password must accept a valid CSRF token').toBe(200);

  const resetToken = await devInboxResetToken(request, user.email);
  await visit(page, `/reset-password?token=${encodeURIComponent(resetToken)}`);
  const newPassword = 'BrandNew123!';
  await page.getByLabel('New password').fill(newPassword);
  await page.getByLabel('Confirm password').fill(newPassword);
  await page.getByRole('button', { name: 'Reset password' }).click();
  await expect(page).toHaveURL(/\/login$/);

  await login(page, { email: user.email, password: newPassword });
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
});

test('logout clears the session and protected routes redirect again', async ({ page }) => {
  await loginAdmin(page);
  await logout(page);

  const cookies = await page.context().cookies();
  const sessionCookies = cookies.filter((cookie) =>
    ['delflow_access', 'delflow_refresh', 'delflow_csrf'].includes(cookie.name),
  );
  expect(sessionCookies).toEqual([]);

  await visit(page, '/users');
  await expect(page).toHaveURL(/\/login$/);
});

test('member account sees no privileged actions and the API returns 403', async ({ page }) => {
  await loginAdmin(page);
  const member: Credentials & { firstName: string; lastName: string } = {
    email: `e2e-rbac-${suffix}@delflow.test`,
    password: 'Member123!',
    firstName: 'E2E',
    lastName: `Rbac ${suffix}`,
  };
  await createUser(page, member);
  await logout(page);

  await login(page, member);
  await visit(page, '/roles');
  await expect(page.getByRole('heading', { name: 'Roles' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create role' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /assign .* to user/i })).toHaveCount(0);

  const token = await csrfToken(page);
  const forbiddenRole = await page.request.post('/api/roles', {
    headers: { 'x-csrf-token': token },
    data: { name: 'forbidden_role', permissionKeys: ['users:read'] },
  });
  expect(forbiddenRole.status(), 'backend must enforce roles:create').toBe(403);

  await visit(page, '/users');
  await expect(page.getByRole('button', { name: 'Create user' })).toHaveCount(0);
  const forbiddenUser = await page.request.post('/api/users', {
    headers: { 'x-csrf-token': token },
    data: {
      email: `e2e-forbidden-${suffix}@delflow.test`,
      password: 'Member123!',
      firstName: 'E2E',
      lastName: 'Forbidden',
    },
  });
  expect(forbiddenUser.status(), 'backend must enforce users:create').toBe(403);
});
