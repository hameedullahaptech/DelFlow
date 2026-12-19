import { Injectable, type OnModuleInit } from '@nestjs/common';
import { NotificationType } from '@prisma/client';
import { JsonLoggerService } from '../common/utils/json-logger.service';
import { NotificationService } from '../modules/notification/notification.service';
import { QueueRegistryService } from '../queues/queue-registry.service';
import { QUEUE_NAMES } from '../queues/queue.constants';
import { WorkerManagerService } from '../queues/worker-manager.service';

interface FanOutJobData {
  recipients?: Array<{
    userId: string;
    type: NotificationType;
    payload: unknown;
  }>;
}

interface ReplayJobData {
  userId?: string;
  type?: NotificationType;
  payload?: unknown;
}

@Injectable()
export class NotificationProcessorRegistrar implements OnModuleInit {
  constructor(
    private readonly workers: WorkerManagerService,
    private readonly queues: QueueRegistryService,
    private readonly notifications: NotificationService,
    private readonly logger: JsonLoggerService,
  ) {}

  onModuleInit(): void {
    this.workers.registerProcessor(QUEUE_NAMES.NOTIFICATIONS, async (job) => {
      switch (job.name) {
        case 'fan-out': {
          const data = job.data as FanOutJobData;
          const recipients = (data.recipients ?? []).filter(
            (item): item is NonNullable<typeof item> =>
              Boolean(item && item.userId && item.type && item.payload),
          );
          const created = await this.notifications.fanOut(recipients);
          return { created };
        }
        case 'daily-summary': {
          const created = await this.notifications.processDailySummary();
          return { created };
        }
        case 'replay': {
          const data = job.data as ReplayJobData;
          if (!data.userId || !data.type || !data.payload) {
            return { replayed: false };
          }
          const notification = await this.notifications.create({
            userId: data.userId,
            type: data.type,
            payload: data.payload,
          });
          return { replayed: Boolean(notification) };
        }
        default:
          throw new Error(`Unsupported notification job: ${job.name}`);
      }
    });

    this.queues.onFailed(QUEUE_NAMES.NOTIFICATIONS, (event) => {
      this.logger.error(
        JSON.stringify({
          event: 'notification.job.failed',
          queue: event.queue,
          jobId: event.jobId,
          failedReason: event.failedReason.slice(0, 200),
        }),
        NotificationProcessorRegistrar.name,
      );
    });
  }
}
