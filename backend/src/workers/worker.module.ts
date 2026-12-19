import { Module } from '@nestjs/common';
import { ConfigModule } from '../config/config.module';
import { CommonModule } from '../common/common.module';
import { PrismaModule } from '../database/prisma/prisma.module';
import { RedisModule } from '../modules/redis/redis.module';
import { PermissionsModule } from '../modules/permissions/permissions.module';
import { UsersModule } from '../modules/users/users.module';
import { QueuesModule } from '../queues/queues.module';
import { EventsModule } from '../events/events.module';
import { EmailModule } from '../modules/email/email.module';
import { AttachmentsModule } from '../modules/attachments/attachments.module';
import { NotificationModule } from '../modules/notification/notification.module';
import { ReportsModule } from '../modules/reports/reports.module';
import { WorkerMonitorService } from './worker-monitor.service';
import { EmailProcessorRegistrar } from './email-processor.registrar';
import { AttachmentCleanupRegistrar } from './attachment-cleanup.registrar';
import { NotificationProcessorRegistrar } from './notification-processor.registrar';
import { ReminderProcessorRegistrar } from './reminder-processor.registrar';
import { ReportExportRegistrar } from './report-export.registrar';
import { CronRegistrationService } from './cron-registration.service';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    CommonModule,
    RedisModule,
    PermissionsModule,
    UsersModule,
    QueuesModule,
    EventsModule,
    EmailModule,
    AttachmentsModule,
    NotificationModule,
    ReportsModule,
  ],
  providers: [
    WorkerMonitorService,
    EmailProcessorRegistrar,
    AttachmentCleanupRegistrar,
    NotificationProcessorRegistrar,
    ReminderProcessorRegistrar,
    ReportExportRegistrar,
    CronRegistrationService,
  ],
  exports: [WorkerMonitorService],
})
export class WorkerModule {}
