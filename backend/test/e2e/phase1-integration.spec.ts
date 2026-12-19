import { QueueRegistryService } from '../../src/queues/queue-registry.service';
import { QUEUE_NAMES } from '../../src/queues/queue.constants';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  MEMBER_EMAIL,
  MEMBER_PASSWORD,
  Phase1Harness,
  type SessionTokens,
  unwrap,
} from './phase1-harness';

describe('Phase 1 authenticated integration flows', () => {
  let harness: Phase1Harness;

  beforeAll(async () => {
    harness = await Phase1Harness.create();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  afterAll(async () => {
    await harness.close();
  });

  it('keeps health public and returns the dependency envelope', async () => {
    const response = await harness.http.get('/api/v1/health').expect(200);
    expect(unwrap<{ status: string }>(response).status).toBe('ok');
    expect(response.body.requestId).toEqual(expect.any(String));
  });

  it('logs in, issues a token pair, and never serializes credential hashes', async () => {
    const tokens = await harness.login();
    expect(tokens.accessToken.split('.')).toHaveLength(3);
    expect(tokens.refreshToken).toHaveLength(43);
    expect(tokens.expiresIn).toBe(900);

    const response = await harness.http
      .get('/api/v1/auth/me')
      .set('Authorization', harness.bearer(tokens.accessToken))
      .expect(200);
    const user = unwrap<Record<string, unknown>>(response);
    expect(user.email).toBe(ADMIN_EMAIL);
    expect(user.roles).toContain('super_admin');
    expect(user.permissions).toContain('users:create');
    expect(JSON.stringify(user)).not.toMatch(/password|hash/i);
  });

  it('enforces authentication and permission-based access to user management', async () => {
    await harness.http.get('/api/v1/users').expect(401);
    const member = await harness.login(MEMBER_EMAIL, MEMBER_PASSWORD);
    await harness.http
      .get('/api/v1/users')
      .set('Authorization', harness.bearer(member.accessToken))
      .expect(200);
    await harness.http
      .post('/api/v1/users')
      .set('Authorization', harness.bearer(member.accessToken))
      .send({
        email: 'denied@phase1.test',
        password: 'DeniedPass1!',
        firstName: 'D',
        lastName: 'N',
      })
      .expect(403);

    const admin = await harness.login();
    const response = await harness.http
      .get('/api/v1/users?page=1&pageSize=2&isActive=true')
      .set('Authorization', harness.bearer(admin.accessToken))
      .expect(200);
    const result = unwrap<{ items: Array<{ email: string }>; total: number; page: number }>(
      response,
    );
    expect(result.page).toBe(1);
    expect(result.total).toBe(2);
    expect(result.items.map((item) => item.email).sort()).toEqual([ADMIN_EMAIL, MEMBER_EMAIL]);
  });

  it('creates, filters, updates, deactivates, reactivates, and soft-deletes users safely', async () => {
    const admin = await harness.login();
    const auth = harness.bearer(admin.accessToken);

    const created = await harness.http
      .post('/api/v1/users')
      .set('Authorization', auth)
      .send({
        email: 'new.user@phase1.test',
        password: 'NewUserPass1!',
        firstName: 'New',
        lastName: 'User',
        timezone: 'Europe/London',
      })
      .expect(201);
    const user = unwrap<{ id: string; roles: string[]; timezone: string }>(created);
    expect(user.roles).toEqual(['member']);
    expect(user.timezone).toBe('Europe/London');
    expect(JSON.stringify(user)).not.toMatch(/password|hash/i);

    await harness.http
      .post('/api/v1/users')
      .set('Authorization', auth)
      .send({
        email: 'new.user@phase1.test',
        password: 'NewUserPass1!',
        firstName: 'New',
        lastName: 'User',
      })
      .expect(409);

    const filtered = await harness.http
      .get('/api/v1/users?search=new.user&isActive=true')
      .set('Authorization', auth)
      .expect(200);
    expect(unwrap<{ total: number }>(filtered).total).toBe(1);

    await harness.http
      .patch(`/api/v1/users/${user.id}`)
      .set('Authorization', auth)
      .send({ firstName: 'Updated', timezone: 'Asia/Karachi' })
      .expect(200);
    await harness.http
      .patch(`/api/v1/users/${user.id}`)
      .set('Authorization', auth)
      .send({ timezone: 'Not/A_Timezone' })
      .expect(400);

    await harness.http
      .post(`/api/v1/users/${user.id}/deactivate`)
      .set('Authorization', auth)
      .expect(201);
    const inactive = await harness.http
      .get('/api/v1/users?isActive=false')
      .set('Authorization', auth)
      .expect(200);
    expect(unwrap<{ total: number }>(inactive).total).toBe(1);

    await harness.http
      .post(`/api/v1/users/${user.id}/reactivate`)
      .set('Authorization', auth)
      .expect(201);
    await harness.http.delete(`/api/v1/users/${user.id}`).set('Authorization', auth).expect(204);
    await harness.http.get(`/api/v1/users/${user.id}`).set('Authorization', auth).expect(404);
  });

  it('protects the last super admin from deactivation, deletion, and role removal', async () => {
    const admin = await harness.login();
    const auth = harness.bearer(admin.accessToken);
    const adminUser = await harness.prisma.user.findUniqueOrThrow({
      where: { email: ADMIN_EMAIL },
      select: { id: true },
    });
    const superAdmin = await harness.prisma.role.findUniqueOrThrow({
      where: { name: 'super_admin' },
      select: { id: true },
    });

    await harness.http
      .post(`/api/v1/users/${adminUser.id}/deactivate`)
      .set('Authorization', auth)
      .expect(403);
    await harness.http
      .delete(`/api/v1/users/${adminUser.id}`)
      .set('Authorization', auth)
      .expect(403);
    await harness.http
      .delete(`/api/v1/roles/${superAdmin.id}/assign/${adminUser.id}`)
      .set('Authorization', auth)
      .expect(400);
  });

  it('creates custom roles and applies permission changes to authorization immediately', async () => {
    const admin = await harness.login();
    const auth = harness.bearer(admin.accessToken);
    const memberUser = await harness.prisma.user.findUniqueOrThrow({
      where: { email: MEMBER_EMAIL },
      select: { id: true },
    });
    const member = await harness.login(MEMBER_EMAIL, MEMBER_PASSWORD);

    await harness.http
      .post('/api/v1/users')
      .set('Authorization', harness.bearer(member.accessToken))
      .send({
        email: 'forbidden@phase1.test',
        password: 'Forbidden1!',
        firstName: 'F',
        lastName: 'U',
      })
      .expect(403);

    await harness.http
      .post('/api/v1/roles')
      .set('Authorization', auth)
      .send({ name: 'Invalid Name', permissionKeys: ['users:read'] })
      .expect(400);

    const created = await harness.http
      .post('/api/v1/roles')
      .set('Authorization', auth)
      .send({
        name: 'user_creator',
        description: 'Can create users',
        permissionKeys: ['users:create'],
      })
      .expect(201);
    const role = unwrap<{ id: string; permissions: string[]; isSystem: boolean }>(created);
    expect(role.permissions).toEqual(['users:create']);
    expect(role.isSystem).toBe(false);

    const updated = await harness.http
      .patch(`/api/v1/roles/${role.id}`)
      .set('Authorization', auth)
      .send({ permissionKeys: ['users:create', 'roles:read'] })
      .expect(200);
    expect(unwrap<{ permissions: string[] }>(updated).permissions.sort()).toEqual([
      'roles:read',
      'users:create',
    ]);

    await harness.http
      .post(`/api/v1/roles/${role.id}/assign/${memberUser.id}`)
      .set('Authorization', auth)
      .expect(201);
    const me = await harness.http
      .get('/api/v1/auth/me')
      .set('Authorization', harness.bearer(member.accessToken))
      .expect(200);
    expect(unwrap<{ permissions: string[] }>(me).permissions).toContain('users:create');

    await harness.http
      .post('/api/v1/users')
      .set('Authorization', harness.bearer(member.accessToken))
      .send({
        email: 'allowed@phase1.test',
        password: 'AllowedPass1!',
        firstName: 'A',
        lastName: 'U',
      })
      .expect(201);

    await harness.http
      .delete(`/api/v1/roles/${role.id}/assign/${memberUser.id}`)
      .set('Authorization', auth)
      .expect(200);
    const afterRemoval = await harness.http
      .get('/api/v1/auth/me')
      .set('Authorization', harness.bearer(member.accessToken))
      .expect(200);
    expect(unwrap<{ permissions: string[] }>(afterRemoval).permissions).not.toContain(
      'users:create',
    );
  });

  it('rejects modification and deletion of system roles and self-assignment of super_admin', async () => {
    const admin = await harness.login();
    const auth = harness.bearer(admin.accessToken);
    const adminUser = await harness.prisma.user.findUniqueOrThrow({
      where: { email: ADMIN_EMAIL },
      select: { id: true },
    });
    const superAdmin = await harness.prisma.role.findUniqueOrThrow({
      where: { name: 'super_admin' },
      select: { id: true },
    });
    const member = await harness.prisma.role.findUniqueOrThrow({
      where: { name: 'member' },
      select: { id: true },
    });

    await harness.http
      .patch(`/api/v1/roles/${member.id}`)
      .set('Authorization', auth)
      .send({ description: 'changed' })
      .expect(400);
    await harness.http.delete(`/api/v1/roles/${member.id}`).set('Authorization', auth).expect(400);
    await harness.http
      .post(`/api/v1/roles/${superAdmin.id}/assign/${adminUser.id}`)
      .set('Authorization', auth)
      .expect(403);
  });

  it('rotates refresh tokens once and revokes the session family on replay', async () => {
    const initial = await harness.login();
    const rotatedResponse = await harness.http
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: initial.refreshToken })
      .expect(200);
    const rotated = unwrap<{ tokens: SessionTokens }>(rotatedResponse).tokens;
    expect(rotated.refreshToken).not.toBe(initial.refreshToken);

    await harness.http
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: initial.refreshToken })
      .expect(401);
    await harness.http
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rotated.refreshToken })
      .expect(401);
  });

  it('completes a single-use password reset using the queued development email', async () => {
    const queues = harness.app.get(QueueRegistryService);
    const generic = { message: 'If an account exists, a password reset link has been sent.' };

    const unknown = await harness.http
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nobody@phase1.test' })
      .expect(200);
    expect(unwrap<{ message: string }>(unknown)).toEqual(generic);

    const known = await harness.http
      .post('/api/v1/auth/forgot-password')
      .send({ email: ADMIN_EMAIL })
      .expect(200);
    expect(unwrap<{ message: string }>(known)).toEqual(generic);

    const jobs = await queues.get(QUEUE_NAMES.EMAIL).getWaiting();
    expect(jobs).toHaveLength(1);
    const jobData = jobs[0]?.data as { resetUrl: string; to: string };
    expect(jobData.to).toBe(ADMIN_EMAIL);
    const token = new URL(jobData.resetUrl).searchParams.get('token');
    expect(token).toMatch(/^[0-9a-f-]{36}$/);
    await harness.email.processPasswordResetJob(jobData);

    const inbox = await harness.http
      .get(`/api/v1/email/dev-messages/latest?email=${encodeURIComponent(ADMIN_EMAIL)}`)
      .expect(200);
    expect(unwrap<{ resetUrl: string }>(inbox).resetUrl).toBe(jobData.resetUrl);

    await harness.http
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'ResetPass1!' })
      .expect(200);
    await harness.http
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'ResetPass2!' })
      .expect(400);
    await harness.http
      .post('/api/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
      .expect(401);
    await harness.http
      .post('/api/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: 'ResetPass1!' })
      .expect(200);
  });
});
