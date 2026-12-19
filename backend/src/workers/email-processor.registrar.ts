import { Injectable, type OnModuleInit } from '@nestjs/common';
import { JsonLoggerService } from '../common/utils/json-logger.service';
import { EmailService } from '../modules/email/email.service';
import { QueueRegistryService } from '../queues/queue-registry.service';
import { QUEUE_NAMES } from '../queues/queue.constants';
import { WorkerManagerService } from '../queues/worker-manager.service';

@Injectable()
export class EmailProcessorRegistrar implements OnModuleInit {
  constructor(
    private readonly workers: WorkerManagerService,
    private readonly queues: QueueRegistryService,
    private readonly email: EmailService,
    private readonly logger: JsonLoggerService,
  ) {}

  onModuleInit(): void {
    this.workers.registerProcessor(QUEUE_NAMES.EMAIL, async (job) => {
      switch (job.name) {
        case 'password-reset':
          await this.email.processPasswordResetJob(job.data);
          return { prepared: true };
        case 'task-notification':
          await this.email.processTaskNotificationJob(job.data);
          return { prepared: true };
        case 'comment-mention':
          await this.email.processCommentMentionJob(job.data);
          return { prepared: true };
        case 'notification':
          await this.email.processNotificationJob(job.data);
          return { prepared: true };
        default:
          throw new Error(`Unsupported email job: ${job.name}`);
      }
    });

    this.queues.onFailed(QUEUE_NAMES.EMAIL, (event) => {
      this.logger.error(
        JSON.stringify({
          event: 'email.job.failed',
          queue: event.queue,
          jobId: event.jobId,
          failedReason: event.failedReason.slice(0, 200),
        }),
        EmailProcessorRegistrar.name,
      );
    });
  }
}
