import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { AppConfigService } from '../src/config/app-config.service';
import { ClockService } from '../src/common/services/clock.service';
import { TokenService } from '../src/common/services/token.service';

const NOW = 1_700_000_000_000;
const SECRET = 'test-access-secret-with-sufficient-length';
const CONFIG = {
  jwt: { accessSecret: SECRET, accessTtlSeconds: 900, refreshTtlSeconds: 604_800 },
  auth: { testClockOffsetMs: 5_000 },
  app: { environment: 'test' },
} as unknown as AppConfigService;

describe('TokenService', () => {
  let service: TokenService;

  beforeEach(() => {
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    service = new TokenService(CONFIG);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('issues an HS256 JWT with jti, sub, email, issuer, audience and a 900s expiry', () => {
    const issued = service.issueAccessToken({ id: 'user-1', email: 'user@example.com' });
    const decoded = jwt.decode(issued.token, { complete: true });

    expect(decoded?.header).toMatchObject({ alg: 'HS256', typ: 'JWT' });
    expect(decoded?.payload).toMatchObject({
      sub: 'user-1',
      jti: issued.jti,
      email: 'user@example.com',
      iss: 'delflow',
      aud: 'delflow-api',
      iat: Math.floor(NOW / 1000),
      exp: Math.floor(NOW / 1000) + 900,
    });
    const payload = decoded?.payload as jwt.JwtPayload;
    expect(payload.exp! - payload.iat!).toBe(900);
    expect(issued.jti).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(issued.expiresAt).toBe(Math.floor(NOW / 1000) + 900);
    expect(service.verifyAccessToken(issued.token)).toMatchObject({
      sub: 'user-1',
      jti: issued.jti,
      email: 'user@example.com',
    });
  });

  it('rejects tokens with the wrong signature, issuer or audience', () => {
    const base = { sub: 'user-1', jti: 'jti-1', email: 'user@example.com' };
    const wrongSecret = jwt.sign(base, 'different-secret', {
      algorithm: 'HS256',
      issuer: 'delflow',
      audience: 'delflow-api',
      expiresIn: 900,
    });
    const wrongIssuer = jwt.sign(base, SECRET, {
      algorithm: 'HS256',
      issuer: 'other',
      audience: 'delflow-api',
      expiresIn: 900,
    });
    const wrongAudience = jwt.sign(base, SECRET, {
      algorithm: 'HS256',
      issuer: 'delflow',
      audience: 'other-api',
      expiresIn: 900,
    });

    for (const token of [wrongSecret, wrongIssuer, wrongAudience, 'garbage']) {
      expect(() => service.verifyAccessToken(token)).toThrow();
    }
  });

  it('rejects a correctly signed token with malformed claims', () => {
    const withoutExpiry = jwt.sign(
      { sub: 'user-1', jti: 'jti-1', email: 'user@example.com' },
      SECRET,
      { algorithm: 'HS256', issuer: 'delflow', audience: 'delflow-api', noTimestamp: true },
    );
    const withoutJti = jwt.sign({ sub: 'user-1', email: 'user@example.com' }, SECRET, {
      algorithm: 'HS256',
      issuer: 'delflow',
      audience: 'delflow-api',
      expiresIn: 900,
    });

    expect(() => service.verifyAccessToken(withoutExpiry)).toThrow('Malformed access token');
    expect(() => service.verifyAccessToken(withoutJti)).toThrow('Malformed access token');
  });

  it('decodes tokens without verifying them and returns null for malformed payloads', () => {
    const issued = service.issueAccessToken({ id: 'user-1', email: 'user@example.com' });
    const withoutJti = jwt.sign({ sub: 'user-1', email: 'user@example.com' }, SECRET, {
      algorithm: 'HS256',
      expiresIn: 900,
    });

    expect(service.decodeAccessToken(issued.token)).toMatchObject({
      sub: 'user-1',
      jti: issued.jti,
    });
    expect(service.decodeAccessToken('not-a-token')).toBeNull();
    expect(service.decodeAccessToken(withoutJti)).toBeNull();
  });

  it('hashes tokens with deterministic SHA-256', () => {
    const expected = createHash('sha256').update('refresh-token').digest('hex');

    expect(service.hashToken('refresh-token')).toBe(expected);
    expect(service.hashToken('refresh-token')).toBe(service.hashToken('refresh-token'));
    expect(service.hashToken('refresh-token')).not.toBe(service.hashToken('other-token'));
    expect(service.hashToken('refresh-token')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('creates unpredictable URL-safe refresh tokens and UUID reset tokens', () => {
    const refreshTokens = Array.from({ length: 25 }, () => service.createRefreshToken());
    const resetTokens = Array.from({ length: 25 }, () => service.createResetToken());

    expect(new Set(refreshTokens).size).toBe(25);
    expect(new Set(resetTokens).size).toBe(25);
    for (const token of refreshTokens) {
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
    for (const token of resetTokens) {
      expect(token).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
    }
  });

  it('exposes the configured access and refresh TTLs', () => {
    expect(service.accessTtlSeconds).toBe(900);
    expect(service.refreshTtlSeconds).toBe(604_800);
  });
});

describe('ClockService', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('applies the configured offset outside production', () => {
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    const clock = new ClockService(CONFIG);

    expect(clock.now()).toBe(NOW + 5_000);
    expect(clock.date().getTime()).toBe(NOW + 5_000);
  });

  it('ignores the configured offset in production', () => {
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
    const productionConfig = {
      ...CONFIG,
      app: { environment: 'production' },
      isProduction: true,
    } as unknown as AppConfigService;
    const clock = new ClockService(productionConfig);

    expect(clock.now()).toBe(NOW);
    expect(clock.date()).toEqual(new Date(NOW));
  });
});
