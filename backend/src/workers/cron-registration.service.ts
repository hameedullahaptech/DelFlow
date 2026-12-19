import { Injectable, type OnModuleInit } from '@nestjs/common';
import { JsonLoggerService } from '../common/utils/json-logger.service';
import { QueueRegistryService } from '../queues/queue-registry.service';
import { QUEUE_NAMES } from '../queues/queue.constants';

/** Stable UTC repeat registrations; user timezone is applied during aggregation. */
@Injectable()
export class CronRegistrationService implements OnModuleInit {
  constructor(
    private readonly queues: QueueRegistryService,
    private readonly logger: JsonLoggerService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.register('daily-summary', '0 8 * * *');
    await this.register('weekly-digest', '0 8 * * 1');
    await this.register('expired-token-cleanup', '0 3 * * *');
  }

  private async register(
    name: 'daily-summary' | 'weekly-digest' | 'expired-token-cleanup',
    pattern: string,
  ): Promise<void> {
    try {
      await this.queues.get(QUEUE_NAMES.SCHEDULER).add(
        name,
        {},
        {
          jobId: name,
          repeat: { pattern, tz: 'UTC' },
          removeOnComplete: true,
        },
      );
      this.logger.log(`Registered stable cron ${name}: ${pattern}`, CronRegistrationService.name);
    } catch (error: unknown) {
      this.logger.warn(
        `Cron registration failed for ${name}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
        CronRegistrationService.name,
      );
    }
  }
}
