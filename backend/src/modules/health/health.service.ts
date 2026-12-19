import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { QueueConnectionService } from '../redis/queue-connection.service';
import type { HealthReport } from '../../health/health.types';

@Injectable()
export class HealthService {
  constructor(
    private readonly config: AppConfigService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly queueConnection: QueueConnectionService,
  ) {}

  async getReport(): Promise<HealthReport> {
    const [database, redis, queue] = await Promise.all([
      this.prisma.checkHealth(),
      this.redis.checkHealth(),
      this.queueConnection.checkHealth(),
    ]);

    return {
      status:
        database.status === 'up' && redis.status === 'up' && queue.status === 'up'
          ? 'ok'
          : 'degraded',
      appName: this.config.app.name,
      environment: this.config.app.environment,
      version: this.config.app.version,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      checks: { database, redis, queue },
    };
  }
}
