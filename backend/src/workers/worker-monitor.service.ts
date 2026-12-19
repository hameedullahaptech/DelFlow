import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { JsonLoggerService } from '../common/utils/json-logger.service';
import { QueueRegistryService } from '../queues/queue-registry.service';
import { ALL_QUEUE_NAMES } from '../queues/queue.constants';

@Injectable()
export class WorkerMonitorService implements OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly queues: QueueRegistryService,
    private readonly config: AppConfigService,
    private readonly logger: JsonLoggerService,
  ) {}

  start(): void {
    if (this.timer) return;
    this.logger.log(
      'Worker bootstrap ready. Phase 1 password-reset processor registered; queue health monitoring is active.',
      WorkerMonitorService.name,
    );
    this.timer = setInterval(() => {
      void this.probe();
    }, this.config.queue.healthIntervalMs);
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  async probe(): Promise<void> {
    for (const name of ALL_QUEUE_NAMES) {
      try {
        const counts = await this.queues.getJobCounts(name);
        this.logger.debug(
          { message: 'Queue health', queue: name, counts },
          WorkerMonitorService.name,
        );
      } catch (error: unknown) {
        this.logger.warn(
          `Queue ${name} health check failed: ${error instanceof Error ? error.message : 'unknown error'}`,
          WorkerMonitorService.name,
        );
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.stop();
  }
}
