import { AuthService } from '../../src/modules/auth/auth.service';
import {
  ADMIN_EMAIL,
  MEMBER_EMAIL,
  MEMBER_PASSWORD,
  Phase1Harness,
  unwrap,
} from './phase1-harness';

describe('Phase 1 security controls', () => {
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

  it('rejects missing, malformed, tampered, and revoked access tokens', async () => {
    const admin = await harness.login();
    const auth = harness.bearer(admin.accessToken);

    await harness.http.get('/api/v1/users').expect(401);
    await harness.http.get('/api/v1/users').set('Authorization', 'Bearer not-a-jwt').expect(401);
    const tampered = `${admin.accessToken.slice(0, -1)}${admin.accessToken.endsWith('A') ? 'B' : 'A'}`;
    await harness.http
      .get('/api/v1/users')
      .set('Authorization', harness.bearer(tampered))
      .expect(401);

    await harness.http
      .post('/api/v1/auth/logout')
      .set('Authorization', auth)
      .send({ refreshToken: admin.refreshToken })
      .expect(200);
    const replayed = await harness.http.get('/api/v1/users').set('Authorization', auth).expect(401);
    expect(replayed.body).toMatchObject({
      statusCode: 401,
      message: 'Access token has been revoked',
      error: 'Unauthorized',
      requestId: expect.any(String),
    });
    expect(JSON.stringify(replayed.body)).not.toContain(admin.accessToken);
    expect(JSON.stringify(replayed.body)).not.toMatch(/eyJ|jti=|secret/i);
  });

  it('rejects mass assignment, weak passwords, invalid timezones, and invalid identifiers', async () => {
    const admin = await harness.login();
    const auth = harness.bearer(admin.accessToken);

    await harness.http
      .post('/api/v1/users')
      .set('Authorization', auth)
      .send({
        email: 'mass@phase1.test',
        password: 'StrongPass1!',
        firstName: 'Mass',
        lastName: 'Assignment',
        roles: ['super_admin'],
      })
      .expect(400);
    await harness.http
      .post('/api/v1/users')
      .set('Authorization', auth)
      .send({
        email: 'weak@phase1.test',
        password: 'weak',
        firstName: 'Weak',
        lastName: 'Password',
      })
      .expect(400);
    await harness.http
      .post('/api/v1/users')
      .set('Authorization', auth)
      .send({
        email: 'tz@phase1.test',
        password: 'StrongPass1!',
        firstName: 'Bad',
        lastName: 'Timezone',
        timezone: 'Mars/Olympus',
      })
      .expect(400);
    await harness.http.get('/api/v1/users/not-a-uuid').set('Authorization', auth).expect(400);

    await harness.http
      .post('/api/v1/roles')
      .set('Authorization', auth)
      .send({ name: 'privileged', permissionKeys: ['users:read'], isSystem: true })
      .expect(400);
  });

  it('returns generic credential errors and locks the account after repeated failures', async () => {
    let lastStatus = 401;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await harness.http
        .post('/api/v1/auth/login')
        .send({ email: MEMBER_EMAIL, password: 'WrongPass1!' });
      lastStatus = response.status;
      expect(response.body.message).toBe('Invalid email or password');
    }
    expect(lastStatus).toBe(401);

    // Call the service directly so the endpoint IP rate limit does not mask the
    // independent per-account lockout behavior.
    const auth = harness.app.get(AuthService);
    let lockedStatus = 0;
    try {
      await auth.login(MEMBER_EMAIL, MEMBER_PASSWORD);
    } catch (error: unknown) {
      lockedStatus =
        error &&
        typeof error === 'object' &&
        'getStatus' in error &&
        typeof error.getStatus === 'function'
          ? (error.getStatus() as number)
          : 0;
    }
    expect(lockedStatus).toBe(423);
  });

  it('makes inactive and soft-deleted accounts unavailable immediately', async () => {
    const admin = await harness.login();
    const auth = harness.bearer(admin.accessToken);
    const memberUser = await harness.prisma.user.findUniqueOrThrow({
      where: { email: MEMBER_EMAIL },
      select: { id: true },
    });

    await harness.http
      .post(`/api/v1/users/${memberUser.id}/deactivate`)
      .set('Authorization', auth)
      .expect(201);
    const inactiveLogin = await harness.http
      .post('/api/v1/auth/login')
      .send({ email: MEMBER_EMAIL, password: MEMBER_PASSWORD })
      .expect(401);
    expect(inactiveLogin.body.message).toBe('Invalid email or password');

    await harness.http
      .post(`/api/v1/users/${memberUser.id}/reactivate`)
      .set('Authorization', auth)
      .expect(201);
    const member = await harness.login(MEMBER_EMAIL, MEMBER_PASSWORD);
    await harness.http
      .delete(`/api/v1/users/${memberUser.id}`)
      .set('Authorization', auth)
      .expect(204);
    await harness.http
      .get('/api/v1/auth/me')
      .set('Authorization', harness.bearer(member.accessToken))
      .expect(401);
  });

  it('returns identical generic responses for known and unknown reset requests', async () => {
    const known = await harness.http
      .post('/api/v1/auth/forgot-password')
      .send({ email: ADMIN_EMAIL })
      .expect(200);
    const unknown = await harness.http
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'missing@phase1.test' })
      .expect(200);
    expect(unwrap<{ message: string }>(known)).toEqual(unwrap<{ message: string }>(unknown));
    expect(JSON.stringify(known.body)).not.toMatch(/token|resetUrl|hash/i);
  });

  it('does not expose passwords or hashes in error responses', async () => {
    const response = await harness.http
      .post('/api/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: 'WrongPass1!' })
      .expect(401);
    expect(JSON.stringify(response.body)).not.toMatch(/WrongPass1!|password_hash|hash/i);
  });
});
