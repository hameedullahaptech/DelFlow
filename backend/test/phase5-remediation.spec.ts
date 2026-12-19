import type { ExecutionContext } from '@nestjs/common';
import { firstValueFrom, of } from 'rxjs';
import type { ClockService } from '../src/common/services/clock.service';
import type { CacheService } from '../src/modules/cache/cache.service';
import type { AppConfigService } from '../src/config/app-config.service';
import { SensitiveOutputInterceptor } from '../src/common/interceptors/sensitive-output.interceptor';
import { BCRYPT_COST } from '../src/common/constants/password.constants';
import type { JsonLoggerService } from '../src/common/utils/json-logger.service';
import { redactForLogging, redactLogString } from '../src/common/utils/safe-log-payload';
import { sanitizeOutput } from '../src/common/utils/sensitive-output';
import { configuration } from '../src/config/configuration';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import type { AttachmentsService } from '../src/modules/attachments/attachments.service';
import type { NotificationService } from '../src/modules/notification/notification.service';
import { RedisService } from '../src/modules/redis/redis.service';
import { PERMISSION_CATALOG } from '../src/modules/permissions/permission.catalog';
import {
  PERMISSION_CATALOG_KEY,
  PERMISSION_CACHE_PREFIX,
  PERMISSION_CACHE_TTL_SECONDS,
  PermissionsService,
} from '../src/modules/permissions/permissions.service';
import type { QueueRegistryService } from '../src/queues/queue-registry.service';
import type { WorkerManagerService } from '../src/queues/worker-manager.service';
import { AttachmentCleanupRegistrar } from '../src/workers/attachment-cleanup.registrar';

function loggerMock(): JsonLoggerService & {
  log: jest.Mock;
  warn: jest.Mock;
  error: jest.Mock;
  debug: jest.Mock;
} {
  return {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  } as unknown as JsonLoggerService & {
    log: jest.Mock;
    warn: jest.Mock;
    error: jest.Mock;
    debug: jest.Mock;
  };
}

describe('Phase 5 log redaction', () => {
  it('redacts sensitive keys, nested values and arrays without mutating the input', () => {
    const input = {
      password: 'hunter2',
      nested: { 'secret-password': 'abc123', token: 't0ken', keep: 'ok' },
      items: [{ apiKey: 'key-1', id: 'user-1' }],
    };

    const redacted = redactForLogging(input) as Record<string, unknown>;

    expect(redacted.password).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>)['secret-password']).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).token).toBe('[REDACTED]');
    expect((redacted.nested as Record<string, unknown>).keep).toBe('ok');
    expect((redacted.items as Array<Record<string, unknown>>)[0]).toEqual({
      apiKey: '[REDACTED]',
      id: 'user-1',
    });
    expect(input.password).toBe('hunter2');
  });

  it('redacts hyphenated assignments, bearer tokens, JWTs and query secrets', () => {
    expect(redactLogString('internal secret-password=abc123')).toBe(
      'internal secret-password=[REDACTED]',
    );
    expect(redactLogString('Authorization: Bearer abc.def.ghi')).toContain('[REDACTED]');
    expect(redactLogString('token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature')).not.toContain(
      'eyJhbGciOiJIUzI1NiJ9',
    );
    expect(redactLogString('/callback?access_token=secret&safe=1')).toContain(
      'access_token=[REDACTED]',
    );
  });

  it('drops stacks, handles circular references and redacts Error messages', () => {
    const circular: Record<string, unknown> = { safe: 'ok' };
    circular.self = circular;

    const redacted = redactForLogging(circular) as Record<string, unknown>;
    expect(redacted.self).toBe('[circular]');

    const error = new Error('secret-token=abc123');
    error.stack = 'Error: secret-token=abc123\n at /secret/path/handler.ts:1:1';
    expect(redactForLogging(error)).toEqual({
      name: 'Error',
      message: 'secret-token=[REDACTED]',
    });
  });
});

describe('Phase 5 response sanitization', () => {
  it('removes sensitive keys recursively without mutating the source object', () => {
    const source = {
      passwordHash: 'hash',
      nested: { tokenHash: 'hash', keep: 'yes' },
      items: [{ refreshToken: 'token', id: 'user-1' }],
      accessToken: 'issued-token',
    };

    expect(sanitizeOutput(source)).toEqual({
      nested: { keep: 'yes' },
      items: [{ id: 'user-1' }],
    });
    expect(source.passwordHash).toBe('hash');
  });

  it('preserves issued tokens only for login and refresh handlers', async () => {
    const interceptor = new SensitiveOutputInterceptor();
    const handler = { handle: () => of({ accessToken: 'issued', passwordHash: 'hash' }) };

    const loginContext = {
      getClass: () => ({ name: 'AuthController' }),
      getHandler: () => ({ name: 'login' }),
    } as unknown as ExecutionContext;
    const refreshContext = {
      getClass: () => ({ name: 'AuthController' }),
      getHandler: () => ({ name: 'refresh' }),
    } as unknown as ExecutionContext;
    const otherContext = {
      getClass: () => ({ name: 'UsersController' }),
      getHandler: () => ({ name: 'getMe' }),
    } as unknown as ExecutionContext;

    await expect(firstValueFrom(interceptor.intercept(loginContext, handler))).resolves.toEqual({
      accessToken: 'issued',
    });
    await expect(firstValueFrom(interceptor.intercept(refreshContext, handler))).resolves.toEqual({
      accessToken: 'issued',
    });
    await expect(firstValueFrom(interceptor.intercept(otherContext, handler))).resolves.toEqual({});
  });
});

describe('Phase 5 bcrypt consistency', () => {
  it('uses the shared production-safe cost as the configuration default', () => {
    const previous = process.env.BCRYPT_ROUNDS;
    delete process.env.BCRYPT_ROUNDS;
    try {
      expect(BCRYPT_COST).toBe(12);
      expect(configuration().auth.bcryptRounds).toBe(12);
    } finally {
      if (previous === undefined) delete process.env.BCRYPT_ROUNDS;
      else process.env.BCRYPT_ROUNDS = previous;
    }
  });
});

describe('Phase 5 permission cache', () => {
  it('uses a bounded cache-aside path and invalidates the effective-permission key', async () => {
    const prisma = {
      userRole: {
        findMany: jest.fn(async () => [
          { role: { permissions: [{ permission: { key: 'users:read' } }] } },
        ]),
      },
    } as unknown as PrismaService;
    const cache = {
      get: jest.fn(async () => null),
      set: jest.fn(async () => undefined),
      delete: jest.fn(async () => 1),
    } as unknown as CacheService;
    const service = new PermissionsService(prisma, cache, loggerMock());

    await expect(service.getEffectivePermissions('user-1')).resolves.toEqual(['users:read']);
    expect(cache.set).toHaveBeenCalledWith(
      `${PERMISSION_CACHE_PREFIX}user-1`,
      ['users:read'],
      PERMISSION_CACHE_TTL_SECONDS,
    );

    jest.mocked(cache.get).mockResolvedValueOnce(['users:read']);
    await expect(service.getEffectivePermissions('user-1')).resolves.toEqual(['users:read']);
    expect(prisma.userRole.findMany).toHaveBeenCalledTimes(1);

    await service.invalidateUser('user-1');
    expect(cache.delete).toHaveBeenCalledWith(`${PERMISSION_CACHE_PREFIX}user-1`);
  });

  it('rejects invalid cached permission entries', async () => {
    const prisma = {
      userRole: { findMany: jest.fn(async () => []) },
    } as unknown as PrismaService;
    const cache = {
      get: jest.fn(async () => ['bogus:permission']),
      set: jest.fn(async () => undefined),
      delete: jest.fn(async () => 1),
    } as unknown as CacheService;
    const service = new PermissionsService(prisma, cache);

    await expect(service.getEffectivePermissions('user-2')).resolves.toEqual([]);
    expect(prisma.userRole.findMany).toHaveBeenCalledTimes(1);
  });

  it('caches, validates and invalidates the permission catalog', async () => {
    const prisma = { userRole: { findMany: jest.fn() } } as unknown as PrismaService;
    const cache = {
      get: jest.fn(async () => PERMISSION_CATALOG),
      set: jest.fn(async () => undefined),
      delete: jest.fn(async () => 1),
    } as unknown as CacheService;
    const service = new PermissionsService(prisma, cache, loggerMock());

    await expect(service.list()).resolves.toBe(PERMISSION_CATALOG);
    jest.mocked(cache.get).mockResolvedValueOnce(null);
    await expect(service.list()).resolves.toBe(PERMISSION_CATALOG);
    expect(cache.set).toHaveBeenCalledWith(
      PERMISSION_CATALOG_KEY,
      PERMISSION_CATALOG,
      PERMISSION_CACHE_TTL_SECONDS,
    );

    jest.mocked(cache.get).mockResolvedValueOnce([{ key: 'bogus:permission' }]);
    await expect(service.list()).resolves.toBe(PERMISSION_CATALOG);

    await service.invalidateCatalog();
    expect(cache.delete).toHaveBeenCalledWith(PERMISSION_CATALOG_KEY);
  });

  it('falls back to source data when cache reads or writes fail', async () => {
    const prisma = {
      userRole: {
        findMany: jest.fn(async () => [
          { role: { permissions: [{ permission: { key: 'users:read' } }] } },
        ]),
      },
    } as unknown as PrismaService;
    const cache = {
      get: jest.fn(async () => {
        throw new Error('cache down');
      }),
      set: jest.fn(async () => {
        throw new Error('cache down');
      }),
      delete: jest.fn(async () => {
        throw new Error('cache down');
      }),
    } as unknown as CacheService;
    const log = loggerMock();
    const service = new PermissionsService(prisma, cache, log);

    await expect(service.list()).resolves.toBe(PERMISSION_CATALOG);
    await expect(service.getEffectivePermissions('user-3')).resolves.toEqual(['users:read']);
    await service.invalidateUser('user-3');
    await service.invalidateCatalog();
    expect(log.warn).toHaveBeenCalled();
  });

  it('works without an injected cache', async () => {
    const prisma = {
      userRole: { findMany: jest.fn(async () => []) },
    } as unknown as PrismaService;
    const service = new PermissionsService(prisma);

    await expect(service.list()).resolves.toBe(PERMISSION_CATALOG);
    await expect(service.getEffectivePermissions('user-4')).resolves.toEqual([]);
    await expect(service.invalidateUser('user-4')).resolves.toBeUndefined();
    await expect(service.invalidateCatalog()).resolves.toBeUndefined();
  });
});

describe('Phase 5 atomic rate-limit counter', () => {
  it('rejects a non-positive TTL and converts the Lua result to a number', async () => {
    const config = {
      redis: {
        host: 'localhost',
        port: 6379,
        password: undefined,
        dbCache: 0,
        connectTimeoutMs: 1_000,
        maxRetriesPerRequest: 1,
      },
    } as unknown as AppConfigService;
    const service = new RedisService(config, loggerMock());
    const client = { eval: jest.fn(async () => '3') };
    Object.defineProperty(service, 'client', { value: client });

    await expect(service.incrementWithExpiry('key', 0)).rejects.toThrow('Invalid rate-limit TTL');
    await expect(service.incrementWithExpiry('key', Number.NaN)).rejects.toThrow(
      'Invalid rate-limit TTL',
    );
    await expect(service.incrementWithExpiry('key', 0.25)).resolves.toBe(3);
    expect(client.eval).toHaveBeenCalledWith(
      expect.stringContaining("redis.call('PEXPIRE', KEYS[1], ARGV[1])"),
      1,
      'key',
      '250',
    );
  });
});

describe('Phase 5 expired-token cleanup', () => {
  it('deletes only expired token rows with a stable clock cutoff and count-only logging', async () => {
    let processor: ((job: { name: string; data: unknown }) => Promise<unknown>) | undefined;
    const workers = {
      registerProcessor: jest.fn(
        (_queue: string, callback: (job: { name: string; data: unknown }) => Promise<unknown>) => {
          processor = callback;
        },
      ),
    } as unknown as WorkerManagerService;
    const queues = { onFailed: jest.fn() } as unknown as QueueRegistryService;
    const cutoff = new Date('2026-01-01T00:00:00.000Z');
    const prisma = {
      refreshToken: { deleteMany: jest.fn(async () => ({ count: 2 })) },
      passwordResetToken: { deleteMany: jest.fn(async () => ({ count: 1 })) },
      $transaction: jest.fn(async (operations: unknown[]) => Promise.all(operations)),
    } as unknown as PrismaService;
    const clock = { date: () => cutoff } as unknown as ClockService;
    const log = loggerMock();
    const registrar = new AttachmentCleanupRegistrar(
      workers,
      queues,
      {} as AttachmentsService,
      {} as NotificationService,
      log,
      prisma,
      clock,
    );

    registrar.onModuleInit();
    expect(workers.registerProcessor).toHaveBeenCalled();
    expect(processor).toBeDefined();
    await expect(processor!({ name: 'expired-token-cleanup', data: {} })).resolves.toEqual({
      refreshTokens: 2,
      resetTokens: 1,
    });

    expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({
      where: { expiresAt: { lt: cutoff } },
    });
    expect(prisma.passwordResetToken.deleteMany).toHaveBeenCalledWith({
      where: { expiresAt: { lt: cutoff } },
    });
    const logText = JSON.stringify(log.log.mock.calls);
    expect(logText).toContain('2 refresh and 1 reset tokens');
    expect(logText).not.toContain('tokenHash');
  });
});
