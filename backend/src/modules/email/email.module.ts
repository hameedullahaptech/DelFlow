import { Module } from '@nestjs/common';
import { QueuesModule } from '../../queues/queues.module';
import { EmailController } from './email.controller';
import { EmailQueueService } from './email-queue.service';
import { EmailService } from './email.service';
import { DevelopmentMailAdapter } from './adapters/development-mail.adapter';
import { SmtpMailAdapter } from './adapters/smtp-mail.adapter';

@Module({
  imports: [QueuesModule],
  controllers: [EmailController],
  providers: [DevelopmentMailAdapter, SmtpMailAdapter, EmailService, EmailQueueService],
  exports: [EmailService, EmailQueueService],
})
export class EmailModule {}
