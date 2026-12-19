import {
  ExecutionContext,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash } from 'node:crypto';
import type { AuthenticatedRequest } from '../src/common/interfaces/authenticated-request.interface';
import type { AuthenticatedUser } from '../src/common/interfaces/authenticated-user.interface';
import { IS_PUBLIC_KEY } from '../src/common/decorators/public.decorator';
import { PERMISSIONS_KEY } from '../src/common/decorators/require-permissions.decorator';
import {
  RATE_LIMIT_KEY,
  type RateLimitMetadata,
} from '../src/common/decorators/rate-limit.decorator';
import { accessTokenBlacklistKey, JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import type { AppConfigService } from '../src/config/app-config.service';
import { PermissionsGuard } from '../src/common/guards/permissions.guard';
import { RateLimitGuard } from '../src/common/guards/rate-limit.guard';
import type { TokenService } from '../src/common/services/token.service';
import type { JsonLoggerService } from '../src/common/utils/json-logger.service';
import type { PermissionKey } from '../src/modules/permissions/permission.catalog';
import type { PermissionsService } from '../src/modules/permissions/permissions.service';
import type { RedisService } from '../src/modules/redis/redis.service';
import type { UsersService } from '../src/modules/users/users.service';

function createContext(options: {
  authorization?: string;
  ip?: string;
  remoteAddress?: string;
  isPublic?: boolean;
  permissions?: PermissionKey[];
  rateLimit?: RateLimitMetadata;
}) {
  const handler = function protectedHandler() {};
  class TestController {}
  const request: Record<string, unknown> = {
    headers: options.authorization === undefined ? {} : { authorization: options.authorization },
  };
  if (options.ip !== undefined) request.ip = options.ip;
  if (options.remoteAddress !== undefined)
    request.socket = { remoteAddress: options.remoteAddress };

  const metadata = new Map<string, unknown>();
  if (options.isPublic !== undefined) metadata.set(IS_PUBLIC_KEY, options.isPublic);
  if (options.permissions !== undefined) metadata.set(PERMISSIONS_KEY, options.permissions);
  if (options.rateLimit !== undefined) metadata.set(RATE_LIMIT_KEY, options.rateLimit);

  const reflector = {
    getAllAndOverride: jest.fn((key: string) => metadata.get(key)),
  } as unknown as Reflector;
  const context = {
    getHandler: () => handler,
    getClass: () => TestController,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;

  return { context, reflector, request, handler, controller: TestController };
}

function createJwtHarness(options: Parameters<typeof createContext>[0] = {}) {
  const claims = {
    sub: 'user-1',
    jti: 'jti-1',
    email: 'user@example.com',
    exp: 1_700_000_900,
    iat: 1_700_000_000,
  };
  const tokens = { verifyAccessToken: jest.fn(() => claims) } as unknown as TokenService;
  const users = {
    findByIdForAuth: jest.fn(async () => ({
      id: 'user-1',
      email: 'user@example.com',
      isActive: true,
      deletedAt: null,
    })),
    getRoleNames: jest.fn(async () => ['member']),
  } as unknown as UsersService;
  const permissions = {
    getEffectivePermissions: jest.fn(async () => ['users:read']),
  } as unknown as PermissionsService;
  const redis = { get: jest.fn(async () => null) } as unknown as RedisService;
  const logger = {
    debug: jest.fn(),
    warn: jest.fn(),
    log: jest.fn(),
  } as unknown as JsonLoggerService;
  const ctx = createContext(options);

  return {
    guard: new JwtAuthGuard(ctx.reflector, tokens, users, permissions, redis, logger),
    tokens,
    users,
    permissions,
    redis,
    logger,
    ...ctx,
  };
}

describe('JwtAuthGuard', () => {
  it('bypasses authentication for @Public handlers without reading headers', async () => {
    const h = createJwtHarness({ isPublic: true });

    await expect(h.guard.canActivate(h.context)).resolves.toBe(true);

    expect(h.reflector.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
      h.handler,
      h.controller,
    ]);
    expect(h.tokens.verifyAccessToken).not.toHaveBeenCalled();
    expect(h.redis.get).not.toHaveBeenCalled();
  });

  it.each([undefined, 'Basic abcdef', 'Bearer '])(
    'rejects a missing or malformed bearer header (%s)',
    async (authorization: string | undefined) => {
      const h = createJwtHarness(authorization === undefined ? {} : { authorization });

      await expect(h.guard.canActivate(h.context)).rejects.toThrow(
        new UnauthorizedException('Authentication is required'),
      );
      expect(h.tokens.verifyAccessToken).not.toHaveBeenCalled();
    },
  );

  it('rejects an invalid or expired token without checking Redis', async () => {
    const h = createJwtHarness({ authorization: 'Bearer invalid.token.value' });
    jest.mocked(h.tokens.verifyAccessToken).mockImplementation(() => {
      throw new Error('jwt expired');
    });

    await expect(h.guard.canActivate(h.context)).rejects.toThrow(
      new UnauthorizedException('Invalid or expired access token'),
    );
    expect(h.redis.get).not.toHaveBeenCalled();
    expect(h.users.findByIdForAuth).not.toHaveBeenCalled();
  });

  it('rejects blacklisted jtis using the exact blacklist key', async () => {
    const h = createJwtHarness({ authorization: 'Bearer valid-token' });
    jest.mocked(h.redis.get).mockResolvedValue('revoked');

    await expect(h.guard.canActivate(h.context)).rejects.toThrow(
      new UnauthorizedException('Access token has been revoked'),
    );

    expect(h.redis.get).toHaveBeenCalledWith(accessTokenBlacklistKey('jti-1'));
    expect(h.redis.get).toHaveBeenCalledWith('delflow:auth:blacklist:jti-1');
    expect(h.users.findByIdForAuth).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing user', null],
    [
      'an inactive user',
      { id: 'user-1', email: 'user@example.com', isActive: false, deletedAt: null },
    ],
    [
      'a soft-deleted user',
      { id: 'user-1', email: 'user@example.com', isActive: true, deletedAt: new Date() },
    ],
  ])('rejects %s', async (_label: string, user: unknown) => {
    const h = createJwtHarness({ authorization: 'Bearer valid-token' });
    jest.mocked(h.users.findByIdForAuth).mockResolvedValue(user as never);

    await expect(h.guard.canActivate(h.context)).rejects.toThrow(
      new UnauthorizedException('Account is unavailable'),
    );
    expect(h.users.getRoleNames).not.toHaveBeenCalled();
    expect(h.permissions.getEffectivePermissions).not.toHaveBeenCalled();
  });

  it('populates request.user with roles, permissions and token metadata', async () => {
    const h = createJwtHarness({ authorization: 'Bearer valid-token' });

    await expect(h.guard.canActivate(h.context)).resolves.toBe(true);

    expect(h.tokens.verifyAccessToken).toHaveBeenCalledWith('valid-token');
    expect(h.redis.get).toHaveBeenCalledWith('delflow:auth:blacklist:jti-1');
    expect(h.users.findByIdForAuth).toHaveBeenCalledWith('user-1');
    expect(h.users.getRoleNames).toHaveBeenCalledWith('user-1');
    expect(h.permissions.getEffectivePermissions).toHaveBeenCalledWith('user-1');
    expect((h.request as { user: AuthenticatedRequest['user'] }).user).toEqual({
      id: 'user-1',
      email: 'user@example.com',
      roles: ['member'],
      permissions: ['users:read'],
      tokenJti: 'jti-1',
      tokenExpiresAt: 1_700_000_900,
    });
    expect(h.logger.debug).toHaveBeenCalledWith(
      'Authenticated request for user user-1',
      'JwtAuthGuard',
    );
  });
});

describe('PermissionsGuard', () => {
  function createPermissionsHarness(
    options: Parameters<typeof createContext>[0] = {},
    user?: AuthenticatedUser,
    config?: AppConfigService,
  ) {
    const ctx = createContext(options);
    if (user) ctx.request.user = user as unknown as Record<string, unknown>;
    const guard = new PermissionsGuard(ctx.reflector, config);
    return { guard, ...ctx };
  }

  it('bypasses checks for @Public handlers', () => {
    const h = createPermissionsHarness({ isPublic: true, permissions: ['users:delete'] });

    expect(h.guard.canActivate(h.context)).toBe(true);
    expect(h.reflector.getAllAndOverride).toHaveBeenCalledWith(IS_PUBLIC_KEY, [
      h.handler,
      h.controller,
    ]);
    expect(h.reflector.getAllAndOverride).not.toHaveBeenCalledWith(PERMISSIONS_KEY, [
      h.handler,
      h.controller,
    ]);
  });

  it('keeps the development convenience when permission metadata is absent', () => {
    const h = createPermissionsHarness({}, undefined, {
      isProduction: false,
    } as AppConfigService);

    expect(h.guard.canActivate(h.context)).toBe(true);
  });

  it('fails closed in production when route permission metadata is absent', () => {
    const h = createPermissionsHarness({}, undefined, {
      isProduction: true,
    } as AppConfigService);

    expect(() => h.guard.canActivate(h.context)).toThrow(
      new ForbiddenException('Route permission metadata is required'),
    );
  });

  it('denies an authenticated user with an invalid permission context', () => {
    const h = createPermissionsHarness({ permissions: ['users:read'] }, {
      id: 'user-1',
      email: 'user@example.com',
      roles: ['member'],
      permissions: 'users:read',
      tokenJti: 'jti-1',
      tokenExpiresAt: 1_700_000_900,
    } as unknown as AuthenticatedUser);

    expect(() => h.guard.canActivate(h.context)).toThrow(
      new ForbiddenException('Permission context is invalid'),
    );
  });

  it('allows a request that has every required permission', () => {
    const h = createPermissionsHarness(
      { permissions: ['users:read', 'roles:read'] },
      {
        id: 'user-1',
        email: 'user@example.com',
        roles: ['member'],
        permissions: ['users:read', 'roles:read', 'users:update'],
        tokenJti: 'jti-1',
        tokenExpiresAt: 1_700_000_900,
      },
    );

    expect(h.guard.canActivate(h.context)).toBe(true);
  });

  it('denies a request missing one of the required permissions', () => {
    const h = createPermissionsHarness(
      { permissions: ['users:read', 'users:delete'] },
      {
        id: 'user-1',
        email: 'user@example.com',
        roles: ['member'],
        permissions: ['users:read'],
        tokenJti: 'jti-1',
        tokenExpiresAt: 1_700_000_900,
      },
    );

    expect(() => h.guard.canActivate(h.context)).toThrow(
      new ForbiddenException('Insufficient permissions'),
    );
  });

  it('requires an authenticated user when permissions are declared', () => {
    const h = createPermissionsHarness({ permissions: ['users:read'] });

    expect(() => h.guard.canActivate(h.context)).toThrow(
      new UnauthorizedException('Authentication is required'),
    );
  });
});

describe('RateLimitGuard', () => {
  function createRateHarness(options: Parameters<typeof createContext>[0] = {}, count = 1) {
    const ctx = createContext(options);
    const redis = { incrementWithExpiry: jest.fn(async () => count) } as unknown as RedisService;
    const logger = {
      debug: jest.fn(),
      warn: jest.fn(),
      log: jest.fn(),
    } as unknown as JsonLoggerService;
    const config = {
      isProduction: false,
      rateLimit: { limit: 100, ttlMs: 60_000, devMultiplier: 1 },
    } as unknown as AppConfigService;
    return {
      guard: new RateLimitGuard(ctx.reflector, redis, logger, config),
      redis,
      logger,
      ...ctx,
    };
  }

  it('applies the global default when no rate limit metadata is present', async () => {
    const h = createRateHarness();
    const digest = createHash('sha256').update('global:unknown').digest('hex');

    await expect(h.guard.canActivate(h.context)).resolves.toBe(true);
    expect(h.redis.incrementWithExpiry).toHaveBeenCalledWith(`delflow:rate:global:${digest}`, 60);
  });

  it('enforces a deterministic per-identity key and window', async () => {
    const h = createRateHarness({ ip: '127.0.0.1', rateLimit: { limit: 5, windowSeconds: 60 } });
    const digest = createHash('sha256')
      .update('TestController.protectedHandler:127.0.0.1')
      .digest('hex');

    await expect(h.guard.canActivate(h.context)).resolves.toBe(true);

    expect(h.reflector.getAllAndOverride).toHaveBeenCalledWith(RATE_LIMIT_KEY, [
      h.handler,
      h.controller,
    ]);
    expect(h.redis.incrementWithExpiry).toHaveBeenCalledWith(
      `delflow:rate:testcontroller.protectedhandler:${digest}`,
      60,
    );
  });

  it('uses the socket address or unknown identity as a fallback', async () => {
    const socket = createRateHarness({
      remoteAddress: '10.0.0.4',
      rateLimit: { limit: 5, windowSeconds: 60 },
    });
    await socket.guard.canActivate(socket.context);
    const socketDigest = createHash('sha256')
      .update('TestController.protectedHandler:10.0.0.4')
      .digest('hex');
    expect(socket.redis.incrementWithExpiry).toHaveBeenCalledWith(
      `delflow:rate:testcontroller.protectedhandler:${socketDigest}`,
      60,
    );

    const unknown = createRateHarness({ rateLimit: { limit: 5, windowSeconds: 60 } });
    await unknown.guard.canActivate(unknown.context);
    const unknownDigest = createHash('sha256')
      .update('TestController.protectedHandler:unknown')
      .digest('hex');
    expect(unknown.redis.incrementWithExpiry).toHaveBeenCalledWith(
      `delflow:rate:testcontroller.protectedhandler:${unknownDigest}`,
      60,
    );
  });

  it('answers 429 when the counter exceeds the limit, even for public routes', async () => {
    const h = createRateHarness(
      { isPublic: true, ip: '1.2.3.4', rateLimit: { limit: 2, windowSeconds: 30 } },
      3,
    );

    const error = await h.guard.canActivate(h.context).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(429);
    expect((error as HttpException).message).toBe('Too many requests');
  });

  it('warns when the global limit rejects an unauthenticated request', async () => {
    const h = createRateHarness({ isPublic: true, ip: '1.2.3.4' }, 101);

    const error = await h.guard.canActivate(h.context).catch((reason: unknown) => reason);
    expect((error as HttpException).getStatus()).toBe(429);
    expect(h.logger.warn).toHaveBeenCalledWith(
      'Global rate limit exceeded for an unauthenticated request',
      'RateLimitGuard',
    );
  });

  it('fails closed with 503 and a warning when Redis is unavailable', async () => {
    const h = createRateHarness({ ip: '1.2.3.4', rateLimit: { limit: 5, windowSeconds: 60 } });
    jest.mocked(h.redis.incrementWithExpiry).mockRejectedValue(new Error('redis down'));

    const error = await h.guard.canActivate(h.context).catch((reason: unknown) => reason);
    expect((error as HttpException).getStatus()).toBe(503);
    expect(h.logger.warn).toHaveBeenCalledWith(
      'Rate limiter unavailable; rejecting request to avoid an unprotected authentication attempt',
      'RateLimitGuard',
    );
  });

  it('honours the non-production multiplier but keeps production limits literal', async () => {
    const h = createRateHarness(
      { isPublic: true, ip: '1.2.3.4', rateLimit: { limit: 2, windowSeconds: 30 } },
      3,
    );
    const config = {
      isProduction: false,
      rateLimit: { devMultiplier: 10 },
    } as unknown as AppConfigService;
    const relaxedGuard = new RateLimitGuard(
      h.reflector,
      h.redis,
      {
        debug: jest.fn(),
        warn: jest.fn(),
        log: jest.fn(),
      } as unknown as JsonLoggerService,
      config,
    );
    await expect(relaxedGuard.canActivate(h.context)).resolves.toBe(true);

    const productionGuard = new RateLimitGuard(
      h.reflector,
      h.redis,
      {
        debug: jest.fn(),
        warn: jest.fn(),
        log: jest.fn(),
      } as unknown as JsonLoggerService,
      { isProduction: true, rateLimit: { devMultiplier: 10 } } as unknown as AppConfigService,
    );
    await expect(productionGuard.canActivate(h.context)).rejects.toMatchObject({
      message: 'Too many requests',
    });
  });
});
