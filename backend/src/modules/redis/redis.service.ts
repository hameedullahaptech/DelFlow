import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { AppConfigService } from '../../config/app-config.service';
import type { DependencyHealth } from '../../health/health.types';
import { checkRedisConnection } from '../../common/utils/redis-health.util';
import { JsonLoggerService } from '../../common/utils/json-logger.service';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private static readonly INCREMENT_WITH_EXPIRY_LUA = `
    local current = redis.call('INCR', KEYS[1])
    if current == 1 then
      redis.call('PEXPIRE', KEYS[1], ARGV[1])
    end
    return current
  `;

  private readonly client: Redis;

  constructor(
    private readonly config: AppConfigService,
    private readonly logger: JsonLoggerService,
  ) {
    const settings = this.config.redis;
    const common = {
      db: settings.dbCache,
      lazyConnect: true,
      enableReadyCheck: true,
      connectTimeout: settings.connectTimeoutMs,
      maxRetriesPerRequest: settings.maxRetriesPerRequest,
      retryStrategy: (attempt: number) => Math.min(attempt * 200, 2000),
      ...(settings.tls ? { tls: {} } : {}),
    };
    this.client = settings.url
      ? new Redis(settings.url, common)
      : new Redis({
          host: settings.host,
          port: settings.port,
          password: settings.password,
          ...common,
        });
  }

  get connection(): Redis {
    return this.client;
  }

  get database(): number {
    return this.config.redis.dbCache;
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.connect();
      this.logger.log(
        `Redis cache connection established on logical database ${this.database}`,
        RedisService.name,
      );
    } catch (error: unknown) {
      this.logger.warn(
        `Redis cache connection is unavailable: ${error instanceof Error ? error.message : 'unknown error'}`,
        RedisService.name,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client.status === 'end') return;
    await this.client.quit();
  }

  checkHealth(): Promise<DependencyHealth> {
    return checkRedisConnection(this.client, this.config.redis.connectTimeoutMs);
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.client.set(key, value, 'EX', Math.max(1, Math.ceil(ttlSeconds)));
  }

  async delete(key: string): Promise<void> {
    await this.client.del(key);
  }

  async incrementWithExpiry(key: string, ttlSeconds: number): Promise<number> {
    if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
      throw new Error('Invalid rate-limit TTL');
    }
    const ttlMs = Math.max(1, Math.ceil(ttlSeconds * 1000));
    const result = await this.client.eval(
      RedisService.INCREMENT_WITH_EXPIRY_LUA,
      1,
      key,
      String(ttlMs),
    );
    return Number(result);
  }

  async listPush(key: string, value: string, maxLength: number, ttlSeconds: number): Promise<void> {
    await this.client
      .multi()
      .lpush(key, value)
      .ltrim(key, 0, Math.max(0, maxLength - 1))
      .expire(key, Math.max(1, Math.ceil(ttlSeconds)))
      .exec();
  }

  async listRange(key: string, start = 0, stop = -1): Promise<string[]> {
    return this.client.lrange(key, start, stop);
  }
}
