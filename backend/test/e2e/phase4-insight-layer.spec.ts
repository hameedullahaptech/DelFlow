import { hashSync } from 'bcryptjs';
import { JobStatus, NotificationType } from '@prisma/client';
import { PERMISSION_KEYS } from '../../src/modules/permissions/permission.catalog';
import { Phase4Harness, PHASE4_PASSWORD, PHASE4_USERS, unwrap } from './phase4-harness';

interface ReportExportStatus {
  jobId: string;
  status: string;
  format: string;
  projectId: string;
  downloadUrl: string | null;
  rowCount: number | null;
}

interface ReportSummary {
  totals: {
    tasks: number;
    completed: number;
    open: number;
    overdue: number;
    completionRate: number;
  };
  completionOverTime: Array<{ completed: number; created: number; remaining: number }>;
  burndown: Array<{ ideal: number; remaining: number }>;
  workload: Array<{ name: string; total: number }>;
  overdueTasks: Array<{ title: string }>;
  history: { statusTransitionsAvailable: boolean; note: string };
}

interface SearchResponse {
  query: string;
  normalizedQuery: string;
  meta: { total: number; page: number; pageSize: number };
  projects: Array<{ name: string }>;
  tasks: Array<{ title: string }>;
  comments: Array<{ preview: string }>;
}

interface SettingsResponse {
  scope: 'user' | 'system';
  settings: {
    notifications: { emailEnabled: boolean; inAppEnabled: boolean; dueSoonReminders: boolean };
    theme: 'system' | 'light' | 'dark';
    defaults: { taskView: 'list' | 'board'; pageSize: 20 | 50 | 100 };
  };
}

describe('Phase 4 insight layer integration and security', () => {
  let harness: Phase4Harness;

  beforeAll(async () => {
    harness = await Phase4Harness.create();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  afterAll(async () => {
    await harness?.close();
  });

  async function token(email: string = PHASE4_USERS.member): Promise<string> {
    return harness.bearer((await harness.login(email)).accessToken);
  }

  async function tokenWithPermissions(label: string, keys: string[]): Promise<string> {
    const permissionLinks = [];
    for (const key of keys) {
      const permission = await harness.prisma.permission.findUniqueOrThrow({ where: { key } });
      permissionLinks.push({ permissionId: permission.id });
    }
    const role = await harness.prisma.role.create({
      data: { name: `phase4-${label.toLowerCase()}`, permissions: { create: permissionLinks } },
    });
    const user = await harness.prisma.user.create({
      data: {
        email: `${label.toLowerCase()}@phase4.test`,
        passwordHash: hashSync(PHASE4_PASSWORD, 4),
        firstName: label,
        lastName: 'Tester',
        timezone: 'UTC',
        isActive: true,
        roles: { create: { roleId: role.id } },
      },
    });
    return token(user.email);
  }

  it('enforces authentication, project membership and validation on report summaries', async () => {
    await harness.http.get(`/api/v1/projects/${harness.projectId}/reports/summary`).expect(401);

    const outsider = await token(PHASE4_USERS.outsider);
    await harness.http
      .get(`/api/v1/projects/${harness.projectId}/reports/summary`)
      .set('Authorization', outsider)
      .expect(403);

    const member = await token();
    await harness.http
      .get(`/api/v1/projects/${harness.projectId}/reports/summary`)
      .query({ from: '01/01/2026' })
      .set('Authorization', member)
      .expect(400);

    const response = await harness.http
      .get(`/api/v1/projects/${harness.projectId}/reports/summary`)
      .query({ from: '2026-01-01', to: '2026-01-31' })
      .set('Authorization', member)
      .expect(200);
    const summary = unwrap<ReportSummary>(response);
    expect(summary.totals).toEqual({
      tasks: 2,
      completed: 1,
      open: 1,
      overdue: 1,
      completionRate: 50,
    });
    expect(summary.history.statusTransitionsAvailable).toBe(true);
    expect(summary.completionOverTime.at(-1)).toMatchObject({ completed: 1, created: 2 });
    expect(summary.burndown.at(-1)?.remaining).toBe(1);
    expect(summary.workload).toEqual(
      expect.arrayContaining([expect.objectContaining({ total: 1 })]),
    );
    expect(summary.overdueTasks[0]?.title).toContain('overdue');
  });

  it('queues exports, mirrors jobs, notifies the requester and serves requester-only downloads', async () => {
    const member = await token();
    const outsider = await token(PHASE4_USERS.outsider);

    await harness.http
      .post(`/api/v1/projects/${harness.projectId}/reports/export`)
      .set('Authorization', member)
      .send({ format: 'xlsx' })
      .expect(400);

    await harness.http
      .post(`/api/v1/projects/${harness.projectId}/reports/export`)
      .set('Authorization', outsider)
      .send({ format: 'csv' })
      .expect(403);

    const created = await harness.http
      .post(`/api/v1/projects/${harness.projectId}/reports/export`)
      .set('Authorization', member)
      .send({ format: 'csv', from: '2026-01-01', to: '2026-01-31' })
      .expect(202);
    const job = unwrap<ReportExportStatus>(created);
    expect(job).toMatchObject({
      status: 'waiting',
      format: 'csv',
      projectId: harness.projectId,
      downloadUrl: null,
    });

    const mirror = await harness.prisma.bullMQJobRecord.findFirst({
      where: { queueName: 'reports', bullmqJobId: `reports:${job.jobId}` },
    });
    expect(mirror).toMatchObject({ jobName: 'generate-export', status: JobStatus.waiting });

    await harness.http
      .get(`/api/v1/reports/exports/${job.jobId}`)
      .set('Authorization', outsider)
      .expect(404);

    const generation = await harness.reports.generate(job.jobId);
    expect(generation).toEqual({ rowCount: 2, format: 'csv' });

    const notification = await harness.prisma.notification.findFirst({
      where: { userId: harness.userIds.member, type: NotificationType.report_ready },
    });
    expect(notification?.payload).toMatchObject({ reportExportId: job.jobId, reportFormat: 'csv' });

    const status = await harness.http
      .get(`/api/v1/reports/exports/${job.jobId}`)
      .set('Authorization', member)
      .expect(200);
    expect(unwrap<ReportExportStatus>(status)).toMatchObject({
      status: 'completed',
      rowCount: 2,
    });
    expect(unwrap<ReportExportStatus>(status).downloadUrl).toContain(
      `/reports/exports/${job.jobId}/download`,
    );

    await harness.http
      .get(`/api/v1/reports/exports/${job.jobId}/download`)
      .set('Authorization', outsider)
      .expect(404);

    const download = await harness.http
      .get(`/api/v1/reports/exports/${job.jobId}/download`)
      .set('Authorization', member)
      .expect(200);
    expect(download.headers['content-disposition']).toContain('attachment; filename=');
    expect(download.text ?? download.body.toString('utf8')).toContain(
      'Phase4token login checklist',
    );
  });

  it('searches only membership-scoped content and isolates the user cache', async () => {
    const member = await token();
    const outsider = await token(PHASE4_USERS.outsider);

    const response = await harness.http
      .get('/api/v1/search')
      .query({ q: 'phase4token' })
      .set('Authorization', member)
      .expect(200);
    const results = unwrap<SearchResponse>(response);
    expect(results.normalizedQuery).toBe('phase4token');
    expect(results.projects.map((item) => item.name)).toContain('Phase4token Login Rewrite');
    expect(results.tasks.map((item) => item.title)).toEqual(
      expect.arrayContaining(['Phase4token login checklist', 'Phase4token overdue follow-up']),
    );
    expect(results.comments[0]?.preview).toContain('phase4token');

    await harness.http
      .get('/api/v1/search')
      .query({ q: 'phase4token' })
      .set('Authorization', outsider)
      .expect(200)
      .then((result) => {
        const outsiderResults = unwrap<SearchResponse>(result);
        expect(outsiderResults.meta.total).toBe(0);
        expect(outsiderResults.projects).toEqual([]);
      });

    const cacheKeys = await harness.redis.connection.keys('delflow:cache:search:*');
    expect(cacheKeys.length).toBeGreaterThanOrEqual(2);
    expect(new Set(cacheKeys.map((key) => key.split(':')[3])).size).toBe(2);
    const ttl = await harness.redis.connection.ttl(cacheKeys[0]!);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(30);

    await harness.http
      .get('/api/v1/search')
      .query({ q: "' OR 1=1 --" })
      .set('Authorization', member)
      .expect(200)
      .then((result) => {
        const injected = unwrap<SearchResponse>(result);
        expect(injected.projects).toEqual([]);
        expect(injected.tasks).toEqual([]);
      });

    await harness.http
      .get(`/api/v1/projects/${harness.projectId}/search`)
      .query({ q: 'phase4token' })
      .set('Authorization', outsider)
      .expect(403);

    const scoped = await harness.http
      .get(`/api/v1/projects/${harness.projectId}/tasks/search`)
      .query({ q: 'phase4token' })
      .set('Authorization', member)
      .expect(200);
    const scopedResults = unwrap<SearchResponse>(scoped);
    expect(scopedResults.projects).toEqual([]);
    expect(scopedResults.comments).toEqual([]);
    expect(scopedResults.tasks).toHaveLength(2);

    expect(await harness.search.invalidateCache()).toBeGreaterThan(0);
    expect(await harness.redis.connection.keys('delflow:cache:search:*')).toEqual([]);
  });

  it('rejects missing, empty and whitespace-only queries without creating cache entries', async () => {
    const member = await token();
    const before = await harness.redis.connection.keys('delflow:cache:search:*');

    await harness.http.get('/api/v1/search').set('Authorization', member).expect(400);
    await harness.http
      .get('/api/v1/search')
      .query({ q: '' })
      .set('Authorization', member)
      .expect(400);
    for (const path of [
      '/api/v1/search',
      `/api/v1/projects/${harness.projectId}/search`,
      `/api/v1/projects/${harness.projectId}/tasks/search`,
    ]) {
      await harness.http.get(path).query({ q: '   ' }).set('Authorization', member).expect(400);
    }

    expect(await harness.redis.connection.keys('delflow:cache:search:*')).toEqual(before);
  });

  it('trims query boundaries, preserves multi-word terms and enforces the length limit', async () => {
    const member = await token();
    const maximum = 'x'.repeat(200);

    for (const input of ['  phase4token   login  ', maximum]) {
      const response = await harness.http
        .get('/api/v1/search')
        .query({ q: input })
        .set('Authorization', member)
        .expect(200);
      const result = unwrap<SearchResponse>(response);
      expect(result.query).toBe(input.trim());
      expect(result.normalizedQuery).toBe(input.trim().replace(/\s+/g, ' ').toLowerCase());
    }

    await harness.http
      .get('/api/v1/search')
      .query({ q: `${maximum}x` })
      .set('Authorization', member)
      .expect(400);
  });

  it('isolates user and system settings and enforces server-side RBAC', async () => {
    const member = await token();
    const admin = await token(PHASE4_USERS.admin);

    const initial = await harness.http
      .get('/api/v1/settings/me')
      .set('Authorization', member)
      .expect(200);
    expect(unwrap<SettingsResponse>(initial)).toEqual({
      scope: 'user',
      settings: {
        notifications: { emailEnabled: true, inAppEnabled: true, dueSoonReminders: true },
        theme: 'system',
        defaults: { taskView: 'list', pageSize: 20 },
      },
    });

    await harness.http
      .patch('/api/v1/settings/system')
      .set('Authorization', member)
      .send({ theme: 'dark' })
      .expect(403);
    await harness.http.get('/api/v1/settings/system').set('Authorization', member).expect(403);

    const updated = await harness.http
      .patch('/api/v1/settings/me')
      .set('Authorization', member)
      .send({ theme: 'dark', defaults: { pageSize: 100 } })
      .expect(200);
    expect(unwrap<SettingsResponse>(updated).settings).toMatchObject({
      theme: 'dark',
      defaults: { pageSize: 100 },
    });

    await harness.http
      .patch('/api/v1/settings/me')
      .set('Authorization', member)
      .send({ theme: 'neon' })
      .expect(400);
    await harness.http
      .patch('/api/v1/settings/me')
      .set('Authorization', member)
      .send({ password: 'secret' })
      .expect(400);

    const system = await harness.http
      .patch('/api/v1/settings/system')
      .set('Authorization', admin)
      .send({ theme: 'light' })
      .expect(200);
    expect(unwrap<SettingsResponse>(system)).toEqual({
      scope: 'system',
      settings: expect.objectContaining({ theme: 'light' }),
    });

    const memberAfter = await harness.http
      .get('/api/v1/settings/me')
      .set('Authorization', member)
      .expect(200);
    expect(unwrap<SettingsResponse>(memberAfter).settings.theme).toBe('dark');

    const audit = await harness.prisma.auditLog.findMany({
      where: {
        module: 'settings',
        action: { in: ['settings.user.updated', 'settings.system.updated'] },
      },
    });
    expect(audit).toHaveLength(2);
    expect(JSON.stringify(audit)).not.toContain('secret');
  });

  it('enforces the settings:read/settings:update matrix on system routes', async () => {
    const none = await tokenWithPermissions('None', []);
    const readOnly = await tokenWithPermissions('Reader', [PERMISSION_KEYS.SETTINGS_READ]);
    const updateOnly = await tokenWithPermissions('Updater', [PERMISSION_KEYS.SETTINGS_UPDATE]);
    const both = await tokenWithPermissions('Both', [
      PERMISSION_KEYS.SETTINGS_READ,
      PERMISSION_KEYS.SETTINGS_UPDATE,
    ]);

    await harness.http.get('/api/v1/settings/system').set('Authorization', none).expect(403);
    await harness.http
      .patch('/api/v1/settings/system')
      .set('Authorization', none)
      .send({ theme: 'dark' })
      .expect(403);

    const readable = await harness.http
      .get('/api/v1/settings/system')
      .set('Authorization', readOnly)
      .expect(200);
    expect(unwrap<SettingsResponse>(readable).scope).toBe('system');
    await harness.http
      .patch('/api/v1/settings/system')
      .set('Authorization', readOnly)
      .send({ theme: 'dark' })
      .expect(403);

    await harness.http.get('/api/v1/settings/system').set('Authorization', updateOnly).expect(403);
    await harness.http
      .patch('/api/v1/settings/system')
      .set('Authorization', updateOnly)
      .send({ theme: 'dark' })
      .expect(200);

    await harness.http.get('/api/v1/settings/system').set('Authorization', both).expect(200);
    const updated = await harness.http
      .patch('/api/v1/settings/system')
      .set('Authorization', both)
      .send({ theme: 'light' })
      .expect(200);
    expect(unwrap<SettingsResponse>(updated).settings.theme).toBe('light');

    await harness.http
      .patch('/api/v1/settings/me')
      .set('Authorization', readOnly)
      .send({ theme: 'dark' })
      .expect(200);
    const admin = await token(PHASE4_USERS.admin);
    await harness.http.get('/api/v1/settings/system').set('Authorization', admin).expect(200);
  });

  it('isolates user settings between accounts and rejects unauthenticated writes', async () => {
    const first = await tokenWithPermissions('First', []);
    const second = await tokenWithPermissions('Second', []);

    const changed = await harness.http
      .patch('/api/v1/settings/me')
      .set('Authorization', first)
      .send({ theme: 'dark', defaults: { pageSize: 100 } })
      .expect(200);
    expect(unwrap<SettingsResponse>(changed).settings).toMatchObject({
      theme: 'dark',
      defaults: { pageSize: 100 },
    });

    const other = await harness.http
      .get('/api/v1/settings/me')
      .set('Authorization', second)
      .expect(200);
    expect(unwrap<SettingsResponse>(other).settings).toMatchObject({
      theme: 'system',
      defaults: { pageSize: 20 },
    });

    await harness.http.patch('/api/v1/settings/me').send({ theme: 'dark' }).expect(401);
    await harness.http.get('/api/v1/settings/system').expect(401);
    await harness.http.patch('/api/v1/settings/system').send({ theme: 'dark' }).expect(401);
  });

  it('rejects unauthenticated insight-layer access consistently', async () => {
    await harness.http.get('/api/v1/search').query({ q: 'phase4token' }).expect(401);
    await harness.http.get('/api/v1/settings/me').expect(401);
    await harness.http.get(`/api/v1/projects/${harness.projectId}/reports/summary`).expect(401);
  });

  it('keeps the disposable database and test password isolated', async () => {
    expect(PHASE4_PASSWORD).toBe('Phase4Pass1!');
    const user = await harness.prisma.user.findUniqueOrThrow({
      where: { email: PHASE4_USERS.member },
    });
    expect(user.email).toContain('@phase4.test');
  });
});
