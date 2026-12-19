import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { EmailService } from '../src/modules/email/email.service';
import { PermissionsModule } from '../src/modules/permissions/permissions.module';
import { UsersModule } from '../src/modules/users/users.module';
import { RedisModule } from '../src/modules/redis/redis.module';
import { CacheService } from '../src/modules/cache/cache.service';
import { QueueConnectionService } from '../src/modules/redis/queue-connection.service';
import { RedisService } from '../src/modules/redis/redis.service';
import { QueueRegistryService } from '../src/queues/queue-registry.service';
import { WorkerManagerService } from '../src/queues/worker-manager.service';
import { EmailProcessorRegistrar } from '../src/workers/email-processor.registrar';
import { WorkerModule } from '../src/workers/worker.module';

describe('Phase 1 worker module', () => {
  let moduleRef: TestingModule;

  beforeEach(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [WorkerModule, UsersModule, PermissionsModule, RedisModule],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(RedisService)
      .useValue({})
      .overrideProvider(QueueConnectionService)
      .useValue({ connection: {} })
      .overrideProvider(CacheService)
      .useValue({})
      .overrideProvider(QueueRegistryService)
      .useValue({
        get: jest.fn(),
        onFailed: jest.fn(),
        getJobCounts: jest.fn().mockResolvedValue({}),
      })
      .overrideProvider(WorkerManagerService)
      .useValue({ registerProcessor: jest.fn() })
      .overrideProvider(EmailService)
      .useValue({ processPasswordResetJob: jest.fn() })
      .compile();
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  it('resolves the Phase 1 password-reset processor through the complete DI graph', async () => {
    await moduleRef.init();
    expect(moduleRef.get(EmailProcessorRegistrar)).toBeDefined();
    expect(moduleRef.get(QueueRegistryService).onFailed).toHaveBeenCalled();
    expect(moduleRef.get(WorkerManagerService).registerProcessor).toHaveBeenCalled();
  });
});
