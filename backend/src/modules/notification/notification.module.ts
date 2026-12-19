import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module';
import { QueuesModule } from '../../queues/queues.module';
import { EmailNotificationChannel } from './channels/email-notification.channel';
import { InAppNotificationChannel } from './channels/in-app-notification.channel';
import { NotificationController } from './notification.controller';
import { NotificationEventListener } from './notification-events.listener';
import { NotificationService } from './notification.service';
import { ReminderSchedulerService } from './reminder-scheduler.service';

@Module({
  imports: [EmailModule, QueuesModule],
  controllers: [NotificationController],
  providers: [
    InAppNotificationChannel,
    EmailNotificationChannel,
    NotificationService,
    NotificationEventListener,
    ReminderSchedulerService,
  ],
  exports: [NotificationService],
})
export class NotificationModule {}
