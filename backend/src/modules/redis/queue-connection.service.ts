import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { AppConfigService } from '../../config/app-config.service';
import type { DependencyHealth } from '../../health/health.types';
import { checkRedisConnection } from '../../common/utils/redis-health.util';
import { JsonLoggerService } from '../../common/utils/json-logger.service';

@Injectable()
export class QueueConnectionService implements OnModuleInit, OnModuleDestroy {
  private readonly client: Redis;

  constructor(
    private readonly config: AppConfigService,
    private readonly logger: JsonLoggerService,
  ) {
    const settings = this.config.redis;
    const common = {
      db: settings.dbQueue,
      lazyConnect: true,
      enableReadyCheck: true,
      connectTimeout: settings.connectTimeoutMs,
      // BullMQ requires maxRetriesPerRequest to be null for blocking commands.
      maxRetriesPerRequest: null,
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
    return this.config.redis.dbQueue;
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.connect();
      this.logger.log(
        `BullMQ Redis connection established on logical database ${this.database}`,
        QueueConnectionService.name,
      );
    } catch (error: unknown) {
      this.logger.warn(
        `BullMQ Redis connection is unavailable: ${error instanceof Error ? error.message : 'unknown error'}`,
        QueueConnectionService.name,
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
}
