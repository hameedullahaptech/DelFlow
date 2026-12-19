import Redis from 'ioredis';
import { QueueConnectionService } from '../src/modules/redis/queue-connection.service';
import { RedisService } from '../src/modules/redis/redis.service';

jest.mock('ioredis', () => {
  return {
    __esModule: true,
    default: jest.fn().mockImplementation(() => ({
      on: jest.fn(),
      connect: jest.fn(),
      quit: jest.fn(),
      ping: jest.fn(),
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
      eval: jest.fn(),
    })),
  };
});

const MockRedis = Redis as unknown as jest.Mock;

function config(overrides: Record<string, unknown> = {}) {
  return {
    redis: {
      url: undefined,
      host: 'localhost',
      port: 6379,
      password: undefined,
      dbCache: 0,
      dbQueue: 1,
      maxRetriesPerRequest: 3,
      connectTimeoutMs: 5000,
      tls: false,
      ...overrides,
    },
  } as any;
}

const logger = { warn: jest.fn() } as any;

describe('Redis client construction compatibility', () => {
  beforeEach(() => {
    MockRedis.mockClear();
  });

  it('uses host/port options for cache when REDIS_URL is absent', () => {
    new RedisService(config(), logger);
    expect(MockRedis).toHaveBeenCalledTimes(1);
    const [options] = MockRedis.mock.calls[0];
    expect(options.host).toBe('localhost');
    expect(options.port).toBe(6379);
    expect(options.db).toBe(0);
    expect(options.maxRetriesPerRequest).toBe(3);
    expect(options.tls).toBeUndefined();
  });

  it('uses REDIS_URL for cache when provided and preserves db/tls', () => {
    new RedisService(config({ url: 'rediss://:token@example.upstash.io:6379', tls: true }), logger);
    expect(MockRedis).toHaveBeenCalledTimes(1);
    const [url, options] = MockRedis.mock.calls[0];
    expect(url).toBe('rediss://:token@example.upstash.io:6379');
    expect(options.db).toBe(0);
    expect(options.maxRetriesPerRequest).toBe(3);
    expect(options.tls).toEqual({});
  });

  it('uses host/port options for queue with BullMQ-safe null maxRetriesPerRequest', () => {
    new QueueConnectionService(config(), logger);
    expect(MockRedis).toHaveBeenCalledTimes(1);
    const [options] = MockRedis.mock.calls[0];
    expect(options.host).toBe('localhost');
    expect(options.db).toBe(1);
    expect(options.maxRetriesPerRequest).toBeNull();
  });

  it('uses REDIS_URL for queue and keeps BullMQ-safe options', () => {
    new QueueConnectionService(
      config({ url: 'rediss://:token@example.upstash.io:6379', tls: true, dbQueue: 1 }),
      logger,
    );
    expect(MockRedis).toHaveBeenCalledTimes(1);
    const [url, options] = MockRedis.mock.calls[0];
    expect(url).toBe('rediss://:token@example.upstash.io:6379');
    expect(options.db).toBe(1);
    expect(options.maxRetriesPerRequest).toBeNull();
    expect(options.tls).toEqual({});
  });
});
