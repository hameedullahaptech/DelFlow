import { BadRequestException } from '@nestjs/common';
import { Queue } from 'bullmq';
import { createHash } from 'node:crypto';
import { CorrelationContextService } from '../src/common/services/correlation-context.service';
import { JsonLoggerService } from '../src/common/utils/json-logger.service';
import { AppConfigService } from '../src/config/app-config.service';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { CacheService } from '../src/modules/cache/cache.service';
import { QueueConnectionService } from '../src/modules/redis/queue-connection.service';
import { RedisService } from '../src/modules/redis/redis.service';
import { isValidSettingValue, SettingsService } from '../src/modules/settings/settings.service';
import { SETTING_KEYS, type UpdateSettingsDto } from '../src/modules/settings/dto/settings.dto';
import { DeadLetterService } from '../src/queues/dead-letter.service';
import { ALL_QUEUE_NAMES, QUEUE_NAMES } from '../src/queues/queue.constants';
import { WorkerMonitorService } from '../src/workers/worker-monitor.service';

const mockRedisClients: Array<Record<string, jest.Mock | string>> = [];
const mockBullQueues: Array<Record<string, jest.Mock>> = [];

jest.mock('ioredis', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => {
    const chain = {
      lpush: jest.fn().mockReturnThis(),
      ltrim: jest.fn().mockReturnThis(),
      expire: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    };
    const client = {
      status: 'wait',
      connect: jest.fn().mockResolvedValue(undefined),
      quit: jest.fn().mockResolvedValue('OK'),
      ping: jest.fn().mockResolvedValue('PONG'),
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue('OK'),
      del: jest.fn().mockResolvedValue(1),
      incr: jest.fn().mockResolvedValue(1),
      expire: jest.fn().mockResolvedValue(1),
      eval: jest.fn().mockResolvedValue(1),
      multi: jest.fn(() => chain),
      lrange: jest.fn().mockResolvedValue([]),
    };
    mockRedisClients.push(client as unknown as Record<string, jest.Mock | string>);
    return client;
  }),
}));

jest.mock('bullmq', () => ({
  Queue: jest.fn().mockImplementation(() => {
    const queue = {
      add: jest.fn().mockResolvedValue({ id: 'dlq_1' }),
      getJobs: jest.fn().mockResolvedValue([]),
      getJobCounts: jest.fn().mockResolvedValue({ waiting: 1, completed: 0 }),
      close: jest.fn().mockResolvedValue(undefined),
    };
    mockBullQueues.push(queue);
    return queue;
  }),
}));

function logger(): JsonLoggerService & {
  log: jest.Mock;
  warn: jest.Mock;
  debug: jest.Mock;
  error: jest.Mock;
  verbose: jest.Mock;
  fatal: jest.Mock;
} {
  return {
    log: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
    error: jest.fn(),
    verbose: jest.fn(),
    fatal: jest.fn(),
  } as unknown as JsonLoggerService & {
    log: jest.Mock;
    warn: jest.Mock;
    debug: jest.Mock;
    error: jest.Mock;
    verbose: jest.Mock;
    fatal: jest.Mock;
  };
}

function config(): AppConfigService {
  const values: Record<string, unknown> = {
    app: { name: 'DelFlow', environment: 'test', version: '0.1.0', port: 4000, prefix: 'api/v1' },
    database: { url: 'postgresql://placeholder', poolSize: 10 },
    redis: {
      host: 'localhost',
      port: 6379,
      password: undefined,
      dbCache: 0,
      dbQueue: 1,
      connectTimeoutMs: 5000,
      maxRetriesPerRequest: 3,
    },
    queue: { concurrency: 5, retryAttempts: 5, backoffDelayMs: 2000, healthIntervalMs: 1000 },
    smtp: { host: 'smtp.example.test', from: 'noreply@example.test' },
    rateLimit: { ttlMs: 60_000, limit: 100, devMultiplier: 2 },
    jwt: {
      accessSecret: 'access-secret-value',
      refreshSecret: 'refresh-secret-value',
      accessTtlSeconds: 900,
      refreshTtlSeconds: 604_800,
    },
    auth: {
      bcryptRounds: 12,
      loginFailureLimit: 5,
      loginLockoutSeconds: 900,
      passwordResetTtlSeconds: 900,
      developmentMailInbox: false,
      testClockOffsetMs: 0,
    },
    storage: { driver: 'local', localPath: './storage/uploads', region: 'us-east-1' },
    corsOrigins: ['http://localhost:3000'],
    logLevel: 'debug',
  };
  return {
    getOrThrow: jest.fn((key: string) => values[key]),
    get app() {
      return values.app;
    },
    get database() {
      return values.database;
    },
    get redis() {
      return values.redis;
    },
    get queue() {
      return values.queue;
    },
    get smtp() {
      return values.smtp;
    },
    get rateLimit() {
      return values.rateLimit;
    },
    get jwt() {
      return values.jwt;
    },
    get auth() {
      return values.auth;
    },
    get storage() {
      return values.storage;
    },
    get corsOrigins() {
      return values.corsOrigins;
    },
    get logLevel() {
      return values.logLevel;
    },
    get isProduction() {
      return values.app === undefined
        ? false
        : (values.app as { environment: string }).environment === 'production';
    },
    get isDebugEnabled() {
      const app = values.app as { environment: string };
      return app.environment !== 'production' && values.logLevel === 'debug';
    },
  } as unknown as AppConfigService;
}

describe('Phase 5 hardening services', () => {
  it('propagates correlation IDs into queue headers only when an ID is active', () => {
    const service = new CorrelationContextService();
    const id = service.createId();
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(service.toJobHeaders()).toEqual({});
    service.runWithId(id, () => {
      expect(service.toJobHeaders()).toEqual({ requestId: id });
      expect(service.getId()).toBe(id);
    });
  });

  it('emits structured JSON for every log level and suppresses debug in production', () => {
    const stdout = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const stderr = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    try {
      const service = new JsonLoggerService({
        service: 'phase5-test',
        logLevel: 'debug',
        isProduction: false,
      });
      service.log('info');
      service.warn('warn');
      service.error('error');
      service.debug('debug');
      service.verbose('verbose');
      service.fatal('fatal');
      expect(stdout.mock.calls.map((call) => JSON.parse(String(call[0])).level)).toEqual([
        'info',
        'warn',
        'debug',
      ]);
      expect(stderr.mock.calls.map((call) => JSON.parse(String(call[0])).level)).toEqual([
        'error',
        'fatal',
      ]);

      stdout.mockClear();
      const production = new JsonLoggerService({
        service: 'phase5-test',
        logLevel: 'debug',
        isProduction: true,
      });
      production.debug('hidden');
      production.log('visible');
      expect(stdout).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(stdout.mock.calls[0][0])).level).toBe('info');
    } finally {
      stdout.mockRestore();
      stderr.mockRestore();
    }
  });

  it('exposes all validated configuration sections through AppConfigService', () => {
    const service = config();
    expect(service.app.name).toBe('DelFlow');
    expect(service.database.poolSize).toBe(10);
    expect(service.redis.dbCache).toBe(0);
    expect(service.queue.retryAttempts).toBe(5);
    expect(service.smtp.host).toBe('smtp.example.test');
    expect(service.rateLimit.limit).toBe(100);
    expect(service.jwt.accessTtlSeconds).toBe(900);
    expect(service.auth.bcryptRounds).toBe(12);
    expect(service.storage.driver).toBe('local');
    expect(service.corsOrigins).toEqual(['http://localhost:3000']);
    expect(service.logLevel).toBe('debug');
    expect(service.isProduction).toBe(false);
    expect(service.isDebugEnabled).toBe(true);
  });

  it('reads every real configuration getter and evaluates production debug guards', () => {
    const source = config();
    const store: Record<string, unknown> = {
      app: source.app,
      database: source.database,
      redis: source.redis,
      queue: source.queue,
      smtp: source.smtp,
      rateLimit: source.rateLimit,
      jwt: source.jwt,
      auth: source.auth,
      storage: source.storage,
      corsOrigins: source.corsOrigins,
      logLevel: source.logLevel,
    };
    const getOrThrow = jest.fn((key: string) => store[key]);
    const service = new AppConfigService({ getOrThrow } as never);

    expect(service.app).toBe(store.app);
    expect(service.database).toBe(store.database);
    expect(service.redis).toBe(store.redis);
    expect(service.queue).toBe(store.queue);
    expect(service.smtp).toBe(store.smtp);
    expect(service.rateLimit).toBe(store.rateLimit);
    expect(service.jwt).toBe(store.jwt);
    expect(service.auth).toBe(store.auth);
    expect(service.storage).toBe(store.storage);
    expect(service.corsOrigins).toBe(store.corsOrigins);
    expect(service.logLevel).toBe('debug');
    expect(service.isProduction).toBe(false);
    expect(service.isDebugEnabled).toBe(true);

    store.logLevel = 'info';
    expect(service.isDebugEnabled).toBe(false);

    store.app = { ...(store.app as object), environment: 'production' };
    store.logLevel = 'debug';
    expect(service.isProduction).toBe(true);
    expect(service.isDebugEnabled).toBe(false);
    expect(getOrThrow).toHaveBeenCalled();
  });

  it('checks, connects and disconnects Prisma without exposing connection details', async () => {
    const service = new PrismaService();
    const connect = jest.fn().mockResolvedValue(undefined);
    const disconnect = jest.fn().mockResolvedValue(undefined);
    (service as unknown as Record<string, unknown>).$connect = connect;
    (service as unknown as Record<string, unknown>).$disconnect = disconnect;
    await service.onModuleInit();
    expect(connect).toHaveBeenCalledTimes(1);

    (service as unknown as Record<string, unknown>).$queryRaw = jest
      .fn()
      .mockResolvedValue([{ ok: 1 }]);
    await expect(service.checkHealth()).resolves.toMatchObject({ status: 'up' });

    (service as unknown as Record<string, unknown>).$queryRaw = jest
      .fn()
      .mockRejectedValue(new Error('connection string with password'));
    await expect(service.checkHealth()).resolves.toMatchObject({
      status: 'down',
      error: 'Database connection unavailable',
    });
    expect(JSON.stringify(await service.checkHealth())).not.toContain('password');

    await service.onModuleDestroy();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('exercises cache read, write, invalidation and malformed-value behavior', async () => {
    const connection = {
      get: jest.fn().mockResolvedValue(JSON.stringify({ value: 1 })),
      set: jest.fn().mockResolvedValue('OK'),
      del: jest.fn().mockResolvedValue(1),
      exists: jest.fn().mockResolvedValue(1),
      scanStream: jest.fn(() =>
        (async function* () {
          yield [];
          yield ['delflow:cache:dashboard:1', 'unrelated:key'];
        })(),
      ),
    };
    const service = new CacheService({ connection } as unknown as RedisService);
    await expect(service.get('dashboard:1')).resolves.toEqual({ value: 1 });
    connection.get.mockResolvedValueOnce('not-json');
    await expect(service.get('dashboard:1')).resolves.toBeNull();
    connection.get.mockResolvedValueOnce(null);
    await expect(service.get('dashboard:1')).resolves.toBeNull();

    await service.set('dashboard:1', { value: 2 }, 60);
    expect(connection.set).toHaveBeenCalledWith(
      'delflow:cache:dashboard:1',
      '{"value":2}',
      'EX',
      60,
    );
    await service.set('defaults', { value: 3 });
    expect(connection.set).toHaveBeenCalledWith('delflow:cache:defaults', '{"value":3}', 'EX', 300);
    await service.delete('dashboard:1');
    await expect(service.exists('dashboard:1')).resolves.toBe(true);
    await expect(service.deleteByPrefix('dashboard:')).resolves.toBe(1);
    expect(connection.del).toHaveBeenCalledWith('delflow:cache:dashboard:1');
  });

  it('exercises Redis cache and queue connection lifecycle and key separation', async () => {
    const cfg = config();
    const log = logger();
    const cache = new RedisService(cfg, log);
    const queue = new QueueConnectionService(cfg, log);
    type MockRedisClient = Record<string, unknown> & { status: string };
    const clientMock = (client: MockRedisClient, key: string) => client[key] as jest.Mock;
    const cacheClient = mockRedisClients[mockRedisClients.length - 2] as unknown as MockRedisClient;
    const queueClient = mockRedisClients[mockRedisClients.length - 1] as unknown as MockRedisClient;

    expect(cache.connection).toBe(cacheClient);
    expect(cache.database).toBe(0);
    expect(queue.connection).toBe(queueClient);
    expect(queue.database).toBe(1);

    await cache.onModuleInit();
    await queue.onModuleInit();
    expect(clientMock(cacheClient, 'connect')).toHaveBeenCalled();
    expect(clientMock(queueClient, 'connect')).toHaveBeenCalled();
    expect(log.log).toHaveBeenCalledTimes(2);

    clientMock(cacheClient, 'connect').mockRejectedValueOnce(new Error('unavailable'));
    await cache.onModuleInit();
    expect(log.warn).toHaveBeenCalled();

    clientMock(queueClient, 'connect').mockRejectedValueOnce(new Error('queue unavailable'));
    await queue.onModuleInit();
    clientMock(queueClient, 'connect').mockRejectedValueOnce('offline');
    await queue.onModuleInit();
    expect(log.warn).toHaveBeenCalledWith(
      'BullMQ Redis connection is unavailable: queue unavailable',
      QueueConnectionService.name,
    );
    expect(log.warn).toHaveBeenCalledWith(
      'BullMQ Redis connection is unavailable: unknown error',
      QueueConnectionService.name,
    );

    await expect(cache.checkHealth()).resolves.toMatchObject({ status: 'up' });
    await expect(queue.checkHealth()).resolves.toMatchObject({ status: 'up' });
    await expect(cache.get('key')).resolves.toBeNull();
    await cache.set('key', 'value', 0.5);
    expect(clientMock(cacheClient, 'set')).toHaveBeenCalledWith('key', 'value', 'EX', 1);
    await cache.delete('key');
    await expect(cache.incrementWithExpiry('key', 30)).resolves.toBe(1);
    expect(clientMock(cacheClient, 'eval')).toHaveBeenCalledWith(
      expect.stringContaining("redis.call('INCR', KEYS[1])"),
      1,
      'key',
      '30000',
    );
    await cache.listPush('key', 'value', 5, 30);
    await expect(cache.listRange('key')).resolves.toEqual([]);

    cacheClient.status = 'end';
    await cache.onModuleDestroy();
    expect(clientMock(cacheClient, 'quit')).not.toHaveBeenCalled();
    queueClient.status = 'ready';
    await queue.onModuleDestroy();
    expect(clientMock(queueClient, 'quit')).toHaveBeenCalled();
    const quitCalls = clientMock(queueClient, 'quit').mock.calls.length;
    queueClient.status = 'end';
    await queue.onModuleDestroy();
    expect(clientMock(queueClient, 'quit')).toHaveBeenCalledTimes(quitCalls);
  });

  it('publishes redacted dead letters, lists safely and closes the queue', async () => {
    const queueConnection = { connection: {} } as unknown as QueueConnectionService;
    const log = logger();
    const service = new DeadLetterService(queueConnection, log);
    await service.publish({
      sourceQueue: QUEUE_NAMES.EMAIL,
      sourceJobId: 'job:1',
      jobName: 'send-email',
      payload: { password: 'secret', userId: 'user-1' },
      error: 'failed',
      attemptsMade: 5,
    });
    const queue = mockBullQueues[mockBullQueues.length - 1];
    const published = queue.add.mock.calls[0][1] as Record<string, unknown>;
    const hashedSuffix = createHash('sha256').update('job:1').digest('hex').slice(0, 32);
    expect(queue.add.mock.calls[0][2]).toMatchObject({ jobId: `dlq_email_${hashedSuffix}` });
    expect(published.payload).not.toHaveProperty('password');
    expect(published.replayPayload).toMatchObject({ userId: 'user-1' });

    queue.getJobs.mockResolvedValue([
      {
        id: 'dlq_1',
        data: {
          sourceQueue: QUEUE_NAMES.EMAIL,
          sourceJobId: 'job:1',
          jobName: 'send-email',
          error: null,
          attemptsMade: undefined,
          failedAt: undefined,
          payload: { password: 'secret', userId: 'user-1' },
        },
      },
    ]);
    await expect(service.list(500)).resolves.toMatchObject({
      total: 1,
      items: [{ id: 'dlq_1', error: null, attemptsMade: 0, failedAt: null }],
    });
    expect(queue.getJobs).toHaveBeenCalledWith(['waiting', 'completed'], 0, 99, false);
    expect((await service.list()).items[0].payload).not.toHaveProperty('password');

    await service.onModuleDestroy();
    expect(queue.close).toHaveBeenCalled();
    expect(log.log).toHaveBeenCalled();
    await service.onModuleDestroy();
    expect(Queue).toHaveBeenCalledWith('dead-letter', expect.any(Object));
  });

  it('probes all queues, logs failures and supports idempotent worker monitoring', async () => {
    jest.useFakeTimers();
    try {
      const queues = { getJobCounts: jest.fn().mockResolvedValue({ waiting: 0 }) };
      const cfg = config();
      const log = logger();
      const service = new WorkerMonitorService(queues as never, cfg, log);
      service.start();
      service.start();
      await jest.advanceTimersByTimeAsync(1000);
      expect(log.debug).toHaveBeenCalledTimes(ALL_QUEUE_NAMES.length);

      queues.getJobCounts.mockRejectedValue(new Error('queue unavailable'));
      await service.probe();
      expect(log.warn).toHaveBeenCalledTimes(ALL_QUEUE_NAMES.length);
      expect(log.warn).toHaveBeenCalledWith(
        `Queue ${QUEUE_NAMES.EMAIL} health check failed: queue unavailable`,
        WorkerMonitorService.name,
      );

      queues.getJobCounts.mockRejectedValue('offline');
      await service.probe();
      expect(log.warn).toHaveBeenCalledWith(
        `Queue ${QUEUE_NAMES.EMAIL} health check failed: unknown error`,
        WorkerMonitorService.name,
      );
      await service.stop();
      await service.onModuleDestroy();
      expect(queues.getJobCounts).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('validates settings and exercises whitelist application, persistence and audit paths', async () => {
    expect(isValidSettingValue(SETTING_KEYS.THEME, 'neon')).toBe(false);
    expect(isValidSettingValue(SETTING_KEYS.PAGE_SIZE, 25)).toBe(false);
    expect(isValidSettingValue(SETTING_KEYS.EMAIL_ENABLED, 'yes')).toBe(false);
    expect(isValidSettingValue('unknown' as typeof SETTING_KEYS.THEME, true)).toBe(false);
    expect(isValidSettingValue(SETTING_KEYS.TASK_VIEW, 'board')).toBe(true);

    const rows = [
      { key: SETTING_KEYS.EMAIL_ENABLED, value: false },
      { key: SETTING_KEYS.IN_APP_ENABLED, value: false },
      { key: SETTING_KEYS.DUE_SOON_REMINDERS, value: false },
      { key: SETTING_KEYS.THEME, value: 'dark' },
      { key: SETTING_KEYS.TASK_VIEW, value: 'board' },
      { key: SETTING_KEYS.PAGE_SIZE, value: 50 },
      { key: 'invalid.key', value: 'ignored' },
    ];
    const findMany = jest.fn().mockResolvedValue(rows);
    const findFirst = jest.fn().mockResolvedValue({ id: 'setting-1' });
    const update = jest.fn().mockResolvedValue({});
    const create = jest.fn().mockResolvedValue({});
    const prisma = {
      setting: { findMany, findFirst },
      $transaction: jest.fn(async (callback: (tx: unknown) => Promise<void>) =>
        callback({ setting: { findFirst, update, create } }),
      ),
    } as never;
    const eventBus = { publishAsync: jest.fn().mockResolvedValue(undefined) };
    const events = eventBus as never;
    const correlation = { getId: jest.fn(() => 'request-1') } as never;
    const service = new SettingsService(prisma, events, correlation);

    await expect(service.getUserSettings('user-1')).resolves.toMatchObject({
      theme: 'dark',
      defaults: { taskView: 'board', pageSize: 50 },
      notifications: { emailEnabled: false, inAppEnabled: false, dueSoonReminders: false },
    });
    await expect(service.getSystemSettings()).resolves.toMatchObject({ theme: 'dark' });

    await expect(
      service.updateUserSettings(
        'user-1',
        { theme: 'neon' } as unknown as UpdateSettingsDto,
        'actor-1',
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.updateUserSettings('user-1', {} as UpdateSettingsDto, 'actor-1'),
    ).resolves.toMatchObject({ theme: 'dark' });

    findFirst.mockResolvedValueOnce(null);
    rows.splice(0, rows.length, { key: SETTING_KEYS.THEME, value: 'dark' });
    findMany
      .mockResolvedValueOnce(rows)
      .mockResolvedValueOnce([{ key: SETTING_KEYS.THEME, value: 'light' }]);
    await expect(
      service.updateSystemSettings({ theme: 'light' } as UpdateSettingsDto, 'actor-1'),
    ).resolves.toMatchObject({ theme: 'light' });
    expect(create).toHaveBeenCalled();
    expect(eventBus.publishAsync).toHaveBeenCalled();
  });
});
