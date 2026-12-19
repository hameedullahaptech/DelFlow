import { Global, Module } from '@nestjs/common';
import { REDIS_CACHE_PORT } from '../../common/contracts/cache.port';
import { CacheService } from '../../modules/cache/cache.service';
import { QueueConnectionService } from './queue-connection.service';
import { RedisService } from './redis.service';

@Global()
@Module({
  providers: [
    RedisService,
    QueueConnectionService,
    CacheService,
    { provide: REDIS_CACHE_PORT, useExisting: RedisService },
  ],
  exports: [RedisService, QueueConnectionService, CacheService, REDIS_CACHE_PORT],
})
export class RedisModule {}
