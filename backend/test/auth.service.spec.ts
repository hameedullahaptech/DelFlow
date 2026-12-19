import { BadRequestException, HttpException, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { compareSync, hashSync } from 'bcryptjs';
import type { AppConfigService } from '../src/config/app-config.service';
import type { AuthAuditService } from '../src/common/services/auth-audit.service';
import type { ClockService } from '../src/common/services/clock.service';
import { TokenService } from '../src/common/services/token.service';
import type { JsonLoggerService } from '../src/common/utils/json-logger.service';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import { EmailQueueService } from '../src/modules/email/email-queue.service';
import type { RedisService } from '../src/modules/redis/redis.service';
import type { SafeUser } from '../src/modules/users/users.types';
import type { UsersService } from '../src/modules/users/users.service';
import { AuthService } from '../src/modules/auth/auth.service';

const NOW = 1_700_000_000_000;
const EMAIL = 'User@Example.com';
const NORMALIZED_EMAIL = 'user@example.com';
const REFRESH_TOKEN = 'refresh-token-abcdefghijklmnopqrstuvwxyz123456';
const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

const CONFIG = {
  app: { frontendUrl: 'http://localhost:3000/' },
  jwt: {
    accessSecret: 'test-access-secret-with-sufficient-length',
    accessTtlSeconds: 900,
    refreshTtlSeconds: 604_800,
  },
  auth: {
    bcryptRounds: 4,
    loginFailureLimit: 3,
    loginLockoutSeconds: 900,
    passwordResetTtlSeconds: 900,
  },
} as unknown as AppConfigService;

const SAFE_USER: SafeUser = {
  id: 'user-1',
  email: NORMALIZED_EMAIL,
  firstName: 'Ada',
  lastName: 'Lovelace',
  avatarUrl: null,
  timezone: 'UTC',
  isActive: true,
  lastLoginAt: null,
  createdAt: new Date(NOW),
  updatedAt: new Date(NOW),
  roles: ['member'],
};

function createHarness() {
  const stored = new Map<string, string>();
  const failureCounts = new Map<string, number>();
  const expiries = new Map<string, number>();

  const tx = {
    refreshToken: {
      updateMany: jest.fn(async () => ({ count: 1 })),
      create: jest.fn(async () => ({})),
    },
    passwordResetToken: { updateMany: jest.fn(async () => ({ count: 1 })) },
    user: { update: jest.fn(async () => ({})) },
  };

  const prisma = {
    refreshToken: {
      findUnique: jest.fn(async () => null),
      create: jest.fn(async () => ({})),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    passwordResetToken: {
      findUnique: jest.fn(async () => null),
      create: jest.fn(async () => ({})),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    user: { findFirst: jest.fn(async () => null) },
    $transaction: jest.fn(async (work: (client: typeof tx) => Promise<unknown>) => work(tx)),
  } as unknown as PrismaService;

  const users = {
    findByEmailForAuth: jest.fn(async () => null),
    updateLastLogin: jest.fn(async () => undefined),
    getMe: jest.fn(async () => SAFE_USER),
  } as unknown as UsersService;

  const tokens = new TokenService(CONFIG);
  jest.spyOn(tokens, 'createRefreshToken').mockReturnValue(REFRESH_TOKEN);

  const clock = {
    now: () => NOW,
    date: () => new Date(NOW),
  } as unknown as ClockService;

  const redis = {
    get: jest.fn(async (key: string) => stored.get(key) ?? null),
    set: jest.fn(async (key: string, value: string, ttl: number) => {
      stored.set(key, value);
      expiries.set(key, ttl);
    }),
    delete: jest.fn(async (key: string) => {
      stored.delete(key);
      failureCounts.delete(key);
    }),
    incrementWithExpiry: jest.fn(async (key: string, ttl: number) => {
      const next = (failureCounts.get(key) ?? 0) + 1;
      failureCounts.set(key, next);
      expiries.set(key, ttl);
      return next;
    }),
  } as unknown as RedisService;

  const emailQueue = {
    enqueuePasswordReset: jest.fn(async () => undefined),
  } as unknown as EmailQueueService;
  const logger = {
    log: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  } as unknown as JsonLoggerService;
  const audit = { record: jest.fn() } as unknown as AuthAuditService;

  const service = new AuthService(
    prisma,
    users,
    tokens,
    clock,
    redis,
    emailQueue,
    CONFIG,
    logger,
    audit,
  );

  return {
    service,
    prisma,
    users,
    tokens,
    clock,
    redis,
    emailQueue,
    logger,
    audit,
    tx,
    stored,
    expiries,
  };
}

const activeCredentials = () => ({
  id: 'user-1',
  email: NORMALIZED_EMAIL,
  passwordHash: hashSync('SecurePass1', 4),
  isActive: true,
  deletedAt: null,
});

describe('AuthService', () => {
  describe('login', () => {
    it('normalizes the email, issues a verifiable token pair, persists the refresh hash and audits success', async () => {
      const h = createHarness();
      const user = activeCredentials();
      jest.mocked(h.users.findByEmailForAuth).mockResolvedValue(user);

      const result = await h.service.login(EMAIL, 'SecurePass1');

      expect(h.users.findByEmailForAuth).toHaveBeenCalledWith(NORMALIZED_EMAIL);
      expect(h.tokens.verifyAccessToken(result.tokens.accessToken)).toMatchObject({
        sub: 'user-1',
        email: NORMALIZED_EMAIL,
      });
      expect(result.tokens).toEqual({
        accessToken: expect.any(String),
        refreshToken: REFRESH_TOKEN,
        expiresIn: 900,
        tokenType: 'Bearer',
      });
      expect(result.user).toBe(SAFE_USER);
      expect(h.prisma.refreshToken.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          tokenHash: sha256(REFRESH_TOKEN),
          expiresAt: new Date(NOW + 604_800_000),
        },
      });
      expect(h.users.updateLastLogin).toHaveBeenCalledWith('user-1');
      expect(h.audit.record).toHaveBeenCalledWith('auth.login.success', { userId: 'user-1' });
      const emailDigest = sha256(NORMALIZED_EMAIL);
      expect(h.redis.delete).toHaveBeenCalledWith(`delflow:auth:login-failures:${emailDigest}`);
      expect(h.redis.delete).toHaveBeenCalledWith(`delflow:auth:login-lock:${emailDigest}`);
    });

    it('returns the same generic error for an unknown user and a wrong password, incrementing the failure counter', async () => {
      for (const credentials of [
        null,
        { ...activeCredentials(), passwordHash: hashSync('OtherPass1', 4) },
      ]) {
        const h = createHarness();
        jest.mocked(h.users.findByEmailForAuth).mockResolvedValue(credentials);

        await expect(h.service.login(NORMALIZED_EMAIL, 'WrongPass1')).rejects.toThrow(
          new UnauthorizedException('Invalid email or password'),
        );

        expect(h.redis.incrementWithExpiry).toHaveBeenCalledWith(
          `delflow:auth:login-failures:${sha256(NORMALIZED_EMAIL)}`,
          900,
        );
        expect(h.audit.record).toHaveBeenCalledWith('auth.login.failure', {
          reason: 'invalid-credentials',
        });
        expect(h.prisma.refreshToken.create).not.toHaveBeenCalled();
      }
    });

    it('rejects inactive and soft-deleted users through the same failure path', async () => {
      for (const credentials of [
        { ...activeCredentials(), isActive: false },
        { ...activeCredentials(), deletedAt: new Date(NOW) },
      ]) {
        const h = createHarness();
        jest.mocked(h.users.findByEmailForAuth).mockResolvedValue(credentials);

        await expect(h.service.login(NORMALIZED_EMAIL, 'SecurePass1')).rejects.toThrow(
          UnauthorizedException,
        );
        expect(h.redis.incrementWithExpiry).toHaveBeenCalledTimes(1);
        expect(h.users.updateLastLogin).not.toHaveBeenCalled();
      }
    });

    it('locks the account after the configured number of failures and answers 423 afterwards', async () => {
      const h = createHarness();
      jest.mocked(h.users.findByEmailForAuth).mockResolvedValue(activeCredentials());

      for (let attempt = 0; attempt < 3; attempt += 1) {
        await expect(h.service.login(NORMALIZED_EMAIL, 'WrongPass1')).rejects.toThrow(
          UnauthorizedException,
        );
      }

      const lockKey = `delflow:auth:login-lock:${sha256(NORMALIZED_EMAIL)}`;
      expect(h.stored.get(lockKey)).toBe('locked');
      expect(h.expiries.get(lockKey)).toBe(900);
      expect(h.users.findByEmailForAuth).toHaveBeenCalledTimes(3);

      const locked = await h.service
        .login(NORMALIZED_EMAIL, 'SecurePass1')
        .catch((error: unknown) => error);
      expect(locked).toBeInstanceOf(HttpException);
      expect((locked as HttpException).getStatus()).toBe(423);
      expect((locked as HttpException).message).toBe('Account temporarily locked');
      expect(h.users.findByEmailForAuth).toHaveBeenCalledTimes(3);
      expect(h.audit.record).toHaveBeenCalledWith('auth.login.locked', {
        reason: 'temporary-lockout',
      });
    });

    it('short-circuits with 423 when a lock is already present in Redis', async () => {
      const h = createHarness();
      h.stored.set(`delflow:auth:login-lock:${sha256(NORMALIZED_EMAIL)}`, 'locked');

      const error = await h.service
        .login(NORMALIZED_EMAIL, 'SecurePass1')
        .catch((reason: unknown) => reason);

      expect((error as HttpException).getStatus()).toBe(423);
      expect(h.users.findByEmailForAuth).not.toHaveBeenCalled();
      expect(h.redis.incrementWithExpiry).not.toHaveBeenCalled();
    });

    it('clears failure and lock keys after a successful login', async () => {
      const h = createHarness();
      const failuresKey = `delflow:auth:login-failures:${sha256(NORMALIZED_EMAIL)}`;
      h.stored.set(failuresKey, '2');
      jest.mocked(h.users.findByEmailForAuth).mockResolvedValue(activeCredentials());

      await h.service.login(NORMALIZED_EMAIL, 'SecurePass1');

      expect(h.redis.delete).toHaveBeenCalledWith(failuresKey);
      expect(h.redis.delete).toHaveBeenCalledWith(
        `delflow:auth:login-lock:${sha256(NORMALIZED_EMAIL)}`,
      );
    });
  });

  describe('refresh', () => {
    const record = (overrides: Record<string, unknown> = {}) => ({
      id: 'token-1',
      userId: 'user-1',
      revoked: false,
      expiresAt: new Date(NOW + 60_000),
      user: { id: 'user-1', email: NORMALIZED_EMAIL, isActive: true, deletedAt: null },
      ...overrides,
    });

    it('rotates a valid refresh token inside a transaction and returns a fresh access token', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.refreshToken.findUnique).mockResolvedValue(record() as never);

      const result = await h.service.refresh(REFRESH_TOKEN);

      expect(h.prisma.refreshToken.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: sha256(REFRESH_TOKEN) },
        include: { user: { select: { id: true, email: true, isActive: true, deletedAt: true } } },
      });
      expect(h.tx.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 'token-1', revoked: false },
        data: { revoked: true },
      });
      expect(h.tx.refreshToken.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          tokenHash: sha256(REFRESH_TOKEN),
          expiresAt: new Date(NOW + 604_800_000),
        },
      });
      expect(result.tokens.refreshToken).toBe(REFRESH_TOKEN);
      expect(h.tokens.verifyAccessToken(result.tokens.accessToken).sub).toBe('user-1');
      expect(result.user).toBe(SAFE_USER);
      expect(h.audit.record).toHaveBeenCalledWith('auth.refresh.success', { userId: 'user-1' });
    });

    it('revokes all sessions when a revoked or expired token is replayed', async () => {
      for (const overrides of [{ revoked: true }, { expiresAt: new Date(NOW - 1) }]) {
        const h = createHarness();
        jest.mocked(h.prisma.refreshToken.findUnique).mockResolvedValue(record(overrides) as never);

        await expect(h.service.refresh(REFRESH_TOKEN)).rejects.toThrow(
          new UnauthorizedException('Invalid refresh token'),
        );
        expect(h.prisma.refreshToken.updateMany).toHaveBeenCalledWith({
          where: { userId: 'user-1', revoked: false },
          data: { revoked: true },
        });
        expect(h.audit.record).toHaveBeenCalledWith('auth.refresh.replay', { userId: 'user-1' });
        expect(h.prisma.$transaction).not.toHaveBeenCalled();
      }
    });

    it('revokes every session when the atomic claim loses a concurrent refresh', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.refreshToken.findUnique).mockResolvedValue(record() as never);
      h.tx.refreshToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(h.service.refresh(REFRESH_TOKEN)).rejects.toThrow(
        new UnauthorizedException('Refresh token has already been used'),
      );

      expect(h.prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', revoked: false },
        data: { revoked: true },
      });
      expect(h.audit.record).toHaveBeenCalledWith('auth.refresh.replay', { userId: 'user-1' });
      expect(h.tx.refreshToken.create).not.toHaveBeenCalled();
    });

    it('refuses refresh for deleted or inactive users without rotating', async () => {
      for (const user of [
        { id: 'user-1', email: NORMALIZED_EMAIL, isActive: false, deletedAt: null },
        { id: 'user-1', email: NORMALIZED_EMAIL, isActive: true, deletedAt: new Date(NOW) },
      ]) {
        const h = createHarness();
        jest.mocked(h.prisma.refreshToken.findUnique).mockResolvedValue(record({ user }) as never);

        await expect(h.service.refresh(REFRESH_TOKEN)).rejects.toThrow(
          new UnauthorizedException('Account is unavailable'),
        );
        expect(h.prisma.$transaction).not.toHaveBeenCalled();
      }
    });

    it('rejects an unknown refresh token without side effects', async () => {
      const h = createHarness();

      await expect(h.service.refresh(REFRESH_TOKEN)).rejects.toThrow(
        new UnauthorizedException('Invalid refresh token'),
      );
      expect(h.prisma.$transaction).not.toHaveBeenCalled();
      expect(h.audit.record).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('blacklists the jti with the remaining TTL and revokes the presented refresh token', async () => {
      const h = createHarness();
      const expiresAt = Math.floor(NOW / 1000) + 900;

      await h.service.logout('user-1', 'jti-1', expiresAt, REFRESH_TOKEN);

      expect(h.prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { tokenHash: sha256(REFRESH_TOKEN), revoked: false },
        data: { revoked: true },
      });
      expect(h.redis.set).toHaveBeenCalledWith('delflow:auth:blacklist:jti-1', 'revoked', 900);
      expect(h.audit.record).toHaveBeenCalledWith('auth.logout', {
        actorId: 'user-1',
        reason: 'explicit-logout',
      });
    });

    it('uses a one-second minimum TTL for an already expired access token', async () => {
      const h = createHarness();

      await h.service.logout('user-2', 'jti-2', Math.floor(NOW / 1000) - 5, REFRESH_TOKEN);

      expect(h.redis.set).toHaveBeenCalledWith('delflow:auth:blacklist:jti-2', 'revoked', 1);
    });
  });

  describe('forgotPassword', () => {
    const generic = 'If an account exists, a password reset link has been sent.';

    it.each(['unknown user', 'inactive or soft-deleted user filtered out by the query'])(
      'returns the generic message without creating a token for an %s',
      async (_label: string) => {
        const h = createHarness();
        jest.mocked(h.prisma.user.findFirst).mockResolvedValue(null);

        const result = await h.service.forgotPassword(EMAIL);

        expect(result).toEqual({ message: generic });
        expect(h.prisma.passwordResetToken.create).not.toHaveBeenCalled();
        expect(h.emailQueue.enqueuePasswordReset).not.toHaveBeenCalled();
        expect(h.audit.record).not.toHaveBeenCalled();
      },
    );

    it('persists a hashed reset token, queues a normalized URL and audits the request', async () => {
      const h = createHarness();
      jest.spyOn(h.tokens, 'createResetToken').mockReturnValue('reset-token-uuid');
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue({
        id: 'user-1',
        email: NORMALIZED_EMAIL,
        firstName: 'Ada',
        lastName: 'Lovelace',
      } as never);

      const result = await h.service.forgotPassword(EMAIL);

      expect(result).toEqual({ message: generic });
      expect(h.prisma.user.findFirst).toHaveBeenCalledWith({
        where: { email: NORMALIZED_EMAIL, deletedAt: null, isActive: true },
        select: { id: true, email: true, firstName: true, lastName: true },
      });
      expect(h.prisma.passwordResetToken.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          tokenHash: sha256('reset-token-uuid'),
          expiresAt: new Date(NOW + 900_000),
        },
      });
      expect(h.emailQueue.enqueuePasswordReset).toHaveBeenCalledWith({
        to: NORMALIZED_EMAIL,
        userName: 'Ada Lovelace',
        resetUrl: 'http://localhost:3000/reset-password?token=reset-token-uuid',
        expiresAt: new Date(NOW + 900_000).toISOString(),
      });
      expect(h.audit.record).toHaveBeenCalledWith('auth.password_reset.requested', {
        userId: 'user-1',
      });
    });

    it('keeps the response generic and logs a warning when queueing fails', async () => {
      const h = createHarness();
      jest.spyOn(h.tokens, 'createResetToken').mockReturnValue('reset-token-uuid');
      jest.mocked(h.prisma.user.findFirst).mockResolvedValue({
        id: 'user-1',
        email: NORMALIZED_EMAIL,
        firstName: 'Ada',
        lastName: 'Lovelace',
      } as never);
      jest.mocked(h.emailQueue.enqueuePasswordReset).mockRejectedValue(new Error('queue down'));

      const result = await h.service.forgotPassword(NORMALIZED_EMAIL);

      expect(result).toEqual({ message: generic });
      expect(h.logger.warn).toHaveBeenCalledWith(
        'Password reset email could not be queued',
        'AuthService',
      );
      expect(h.prisma.passwordResetToken.create).toHaveBeenCalled();
      expect(h.audit.record).toHaveBeenCalledWith('auth.password_reset.requested', {
        userId: 'user-1',
      });
    });
  });

  describe('resetPassword', () => {
    const validRecord = () => ({
      id: 'reset-1',
      userId: 'user-1',
      used: false,
      expiresAt: new Date(NOW + 60_000),
    });

    it('rejects mismatched confirmation before touching the database', async () => {
      const h = createHarness();

      await expect(
        h.service.resetPassword('reset-token-uuid', 'NewSecurePass1', 'DifferentPass1'),
      ).rejects.toThrow(new BadRequestException('Passwords do not match'));
      expect(h.prisma.passwordResetToken.findUnique).not.toHaveBeenCalled();
    });

    it.each([
      ['unknown token', null],
      ['already used token', { ...validRecord(), used: true }],
      ['expired token', { ...validRecord(), expiresAt: new Date(NOW - 1) }],
    ])('rejects an %s', async (_label: string, record: unknown) => {
      const h = createHarness();
      jest.mocked(h.prisma.passwordResetToken.findUnique).mockResolvedValue(record as never);

      await expect(h.service.resetPassword('reset-token-uuid', 'NewSecurePass1')).rejects.toThrow(
        new BadRequestException('Invalid or expired reset token'),
      );
      expect(h.prisma.$transaction).not.toHaveBeenCalled();
    });

    it('hashes with the configured bcrypt cost, consumes the token and revokes refresh sessions', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.passwordResetToken.findUnique).mockResolvedValue(validRecord() as never);

      await h.service.resetPassword('reset-token-uuid', 'NewSecurePass1', 'NewSecurePass1');

      expect(h.prisma.passwordResetToken.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: sha256('reset-token-uuid') },
        select: { id: true, userId: true, used: true, expiresAt: true },
      });
      const update = jest.mocked(h.tx.user.update).mock.calls[0]?.[0] as unknown as {
        data: { passwordHash: string };
      };
      expect(update.data.passwordHash).toMatch(/^\$2[aby]\$04\$/);
      expect(compareSync('NewSecurePass1', update.data.passwordHash)).toBe(true);
      expect(h.tx.passwordResetToken.updateMany).toHaveBeenCalledWith({
        where: { id: 'reset-1', used: false, expiresAt: { gt: new Date(NOW) } },
        data: { used: true },
      });
      expect(h.tx.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: { passwordHash: update.data.passwordHash },
      });
      expect(h.tx.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', revoked: false },
        data: { revoked: true },
      });
      expect(h.audit.record).toHaveBeenCalledWith('auth.password_reset.completed', {
        userId: 'user-1',
      });
    });

    it('fails when the token was consumed concurrently before the password update', async () => {
      const h = createHarness();
      jest.mocked(h.prisma.passwordResetToken.findUnique).mockResolvedValue(validRecord() as never);
      h.tx.passwordResetToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(h.service.resetPassword('reset-token-uuid', 'NewSecurePass1')).rejects.toThrow(
        BadRequestException,
      );

      expect(h.tx.user.update).not.toHaveBeenCalled();
      expect(h.tx.refreshToken.updateMany).not.toHaveBeenCalled();
      expect(h.audit.record).not.toHaveBeenCalled();
    });
  });
});
