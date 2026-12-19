import { Module } from '@nestjs/common';
import { QueuesModule } from '../../queues/queues.module';
import { ProjectsModule } from '../projects/projects.module';
import { AttachmentMimeService } from './attachment-mime.service';
import { AttachmentsController } from './attachments.controller';
import { AttachmentsService } from './attachments.service';
import { StorageService } from './storage.service';

@Module({
  imports: [ProjectsModule, QueuesModule],
  controllers: [AttachmentsController],
  providers: [AttachmentMimeService, StorageService, AttachmentsService],
  exports: [AttachmentsService, StorageService],
})
export class AttachmentsModule {}
