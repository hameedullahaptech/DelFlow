import { Injectable } from '@nestjs/common';
import { EmailQueueService } from '../../email/email-queue.service';
import type {
  NotificationChannel,
  NotificationChannelResult,
  NotificationDelivery,
} from '../notification-channel.interface';

@Injectable()
export class EmailNotificationChannel implements NotificationChannel {
  readonly name = 'email';

  constructor(private readonly emailQueue: EmailQueueService) {}

  async deliver(input: NotificationDelivery): Promise<NotificationChannelResult> {
    if (!input.email) return { channel: this.name, delivered: false };
    await this.emailQueue.enqueueNotification({
      to: input.email,
      userName: input.userName ?? 'there',
      type: input.type,
      title: input.payload.title,
      message: input.payload.message,
      actionUrl: input.payload.actionUrl,
    });
    return { channel: this.name, delivered: true };
  }
}
