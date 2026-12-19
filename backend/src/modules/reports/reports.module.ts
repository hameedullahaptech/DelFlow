import { Module } from '@nestjs/common';
import { AttachmentsModule } from '../attachments/attachments.module';
import { NotificationModule } from '../notification/notification.module';
import { ProjectsModule } from '../projects/projects.module';
import { QueuesModule } from '../../queues/queues.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [ProjectsModule, AttachmentsModule, NotificationModule, QueuesModule],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
