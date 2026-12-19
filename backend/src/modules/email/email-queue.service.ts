import { Injectable } from '@nestjs/common';
import { QueueRegistryService } from '../../queues/queue-registry.service';
import { CorrelationContextService } from '../../common/services/correlation-context.service';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import type { NotificationEmailJob } from '../notification/dto/notification-email.job';
import type { CommentMentionEmailJob, TaskNotificationEmailJob } from './dto/phase2-email.job';

export interface PasswordResetEmailPayload {
  to: string;
  userName: string;
  resetUrl: string;
  expiresAt: string;
}

@Injectable()
export class EmailQueueService {
  constructor(
    private readonly queues: QueueRegistryService,
    private readonly correlation: CorrelationContextService,
  ) {}

  private options(): { attempts: number; backoff: { type: 'exponential'; delay: number } } {
    return { attempts: 5, backoff: { type: 'exponential', delay: 2000 } };
  }

  async enqueuePasswordReset(payload: PasswordResetEmailPayload): Promise<void> {
    await this.queues.add(
      QUEUE_NAMES.EMAIL,
      'password-reset',
      { ...payload, requestId: this.correlation.toJobHeaders().requestId },
      this.options(),
    );
  }

  async enqueueTaskNotification(payload: TaskNotificationEmailJob): Promise<void> {
    await this.queues.add(
      QUEUE_NAMES.EMAIL,
      'task-notification',
      { ...payload, requestId: this.correlation.toJobHeaders().requestId },
      this.options(),
    );
  }

  async enqueueMention(payload: CommentMentionEmailJob): Promise<void> {
    await this.queues.add(
      QUEUE_NAMES.EMAIL,
      'comment-mention',
      { ...payload, requestId: this.correlation.toJobHeaders().requestId },
      this.options(),
    );
  }

  async enqueueNotification(payload: NotificationEmailJob): Promise<void> {
    await this.queues.add(
      QUEUE_NAMES.EMAIL,
      'notification',
      { ...payload, requestId: this.correlation.toJobHeaders().requestId },
      this.options(),
    );
  }
}
