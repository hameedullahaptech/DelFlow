import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from '../src/modules/health/health.controller';
import { HealthService } from '../src/modules/health/health.service';
import type { AppConfigService } from '../src/config/app-config.service';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import type { RedisService } from '../src/modules/redis/redis.service';
import type { QueueConnectionService } from '../src/modules/redis/queue-connection.service';

function createService(overrides: {
  database: 'up' | 'down';
  redis: 'up' | 'down';
  queue: 'up' | 'down';
}): HealthService {
  const config = {
    app: { name: 'DelFlow', environment: 'test', version: '0.1.0' },
  } as AppConfigService;
  const dependency = (status: 'up' | 'down') => ({ status, responseTimeMs: 2 });
  const prisma = { checkHealth: async () => dependency(overrides.database) } as PrismaService;
  const redis = { checkHealth: async () => dependency(overrides.redis) } as RedisService;
  const queue = { checkHealth: async () => dependency(overrides.queue) } as QueueConnectionService;
  return new HealthService(config, prisma, redis, queue);
}

describe('HealthService', () => {
  it('reports ok only when every dependency is up', async () => {
    const report = await createService({ database: 'up', redis: 'up', queue: 'up' }).getReport();
    expect(report.status).toBe('ok');
    expect(report.appName).toBe('DelFlow');
    expect(new Date(report.timestamp).toISOString()).toBe(report.timestamp);
  });

  it('reports degraded when Redis is down', async () => {
    const report = await createService({ database: 'up', redis: 'down', queue: 'up' }).getReport();
    expect(report.status).toBe('degraded');
    expect(report.checks.redis.status).toBe('down');
  });

  it('returns a readiness report when all dependencies are up', async () => {
    const controller = new HealthController(
      createService({ database: 'up', redis: 'up', queue: 'up' }),
    );
    const report = await controller.getReadiness();
    expect(report.status).toBe('ok');
  });

  it('returns 503 from readiness when a dependency is down', async () => {
    const controller = new HealthController(
      createService({ database: 'up', redis: 'down', queue: 'up' }),
    );
    await expect(controller.getReadiness()).rejects.toThrow(ServiceUnavailableException);
  });
});
