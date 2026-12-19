import { Injectable, type OnModuleInit } from '@nestjs/common';
import { validateOrReject } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { AppConfigService } from '../../config/app-config.service';
import { JsonLoggerService } from '../../common/utils/json-logger.service';
import { SmtpMailAdapter } from './adapters/smtp-mail.adapter';
import { DevelopmentMailAdapter } from './adapters/development-mail.adapter';
import { NotificationEmailJob } from '../notification/dto/notification-email.job';
import { notificationTemplate } from '../notification/templates/notification-email.template';
import { PasswordResetEmailJob } from './dto/password-reset-email.job';
import { CommentMentionEmailJob, TaskNotificationEmailJob } from './dto/phase2-email.job';
import type { DevelopmentMailMessage, MailAdapter } from './mail-adapter.interface';
import {
  commentMentionTemplate,
  taskNotificationTemplate,
} from './templates/phase2-email.template';

@Injectable()
export class EmailService implements OnModuleInit {
  private adapter!: MailAdapter;

  constructor(
    private readonly config: AppConfigService,
    private readonly smtpAdapter: SmtpMailAdapter,
    private readonly developmentAdapter: DevelopmentMailAdapter,
    private readonly logger: JsonLoggerService,
  ) {}

  onModuleInit(): void {
    const smtpConfigured = Boolean(this.config.smtp.host && this.config.smtp.from);
    if (smtpConfigured) {
      this.adapter = this.smtpAdapter;
      this.logger.log('Email provider configured: SMTP', EmailService.name);
      return;
    }
    this.adapter = this.developmentAdapter;
    if (this.config.isProduction) {
      throw new Error('Production email provider is not configured');
    }
    this.logger.warn(
      'SMTP is not configured; password reset delivery is simulated in the development inbox and was not sent',
      EmailService.name,
    );
  }

  get providerName(): string {
    return this.adapter?.name ?? 'uninitialized';
  }

  async processPasswordResetJob(payload: unknown): Promise<void> {
    const job = plainToInstance(PasswordResetEmailJob, payload ?? {});
    await validateOrReject(job, { whitelist: true, forbidNonWhitelisted: true });
    await this.adapter.sendPasswordReset({
      to: job.to,
      userName: job.userName,
      resetUrl: job.resetUrl,
      expiresAt: job.expiresAt,
    });
    this.logger.log(`Password reset email prepared for ${job.to}`, EmailService.name);
  }

  async processTaskNotificationJob(payload: unknown): Promise<void> {
    const job = plainToInstance(TaskNotificationEmailJob, payload ?? {});
    await validateOrReject(job, { whitelist: true, forbidNonWhitelisted: true });
    const template = taskNotificationTemplate(job);
    await this.adapter.sendNotification({ to: job.to, kind: 'task', ...template });
    this.logger.log(`Task notification prepared for ${job.to}`, EmailService.name);
  }

  async processCommentMentionJob(payload: unknown): Promise<void> {
    const job = plainToInstance(CommentMentionEmailJob, payload ?? {});
    await validateOrReject(job, { whitelist: true, forbidNonWhitelisted: true });
    const template = commentMentionTemplate(job);
    await this.adapter.sendNotification({ to: job.to, kind: 'mention', ...template });
    this.logger.log(`Comment mention notification prepared for ${job.to}`, EmailService.name);
  }

  async processNotificationJob(payload: unknown): Promise<void> {
    const job = plainToInstance(NotificationEmailJob, payload ?? {});
    await validateOrReject(job, { whitelist: true, forbidNonWhitelisted: true });
    const template = notificationTemplate(job.type, job);
    await this.adapter.sendNotification({ to: job.to, kind: 'notification', ...template });
    this.logger.log(`Notification email prepared for ${job.to}`, EmailService.name);
  }

  developmentMessages(): readonly DevelopmentMailMessage[] {
    return this.developmentAdapter.all();
  }

  async latestDevelopmentMessage(email?: string): Promise<DevelopmentMailMessage | null> {
    return this.developmentAdapter.latestAsync(email);
  }
}
