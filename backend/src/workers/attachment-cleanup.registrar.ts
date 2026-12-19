import { Injectable, Optional, type OnModuleInit } from '@nestjs/common';
import { ClockService } from '../common/services/clock.service';
import { JsonLoggerService } from '../common/utils/json-logger.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { AttachmentsService } from '../modules/attachments/attachments.service';
import { NotificationService } from '../modules/notification/notification.service';
import { QueueRegistryService } from '../queues/queue-registry.service';
import { QUEUE_NAMES } from '../queues/queue.constants';
import { WorkerManagerService } from '../queues/worker-manager.service';

interface AttachmentCleanupJobData {
  fileKey?: string;
}

@Injectable()
export class AttachmentCleanupRegistrar implements OnModuleInit {
  constructor(
    private readonly workers: WorkerManagerService,
    private readonly queues: QueueRegistryService,
    private readonly attachments: AttachmentsService,
    private readonly notifications: NotificationService,
    private readonly logger: JsonLoggerService,
    @Optional() private readonly prisma?: PrismaService,
    @Optional() private readonly clock?: ClockService,
  ) {}

  onModuleInit(): void {
    this.workers.registerProcessor(QUEUE_NAMES.SCHEDULER, async (job) => {
      if (job.name === 'daily-summary') {
        const created = await this.notifications.processDailySummary();
        return { created };
      }
      if (job.name === 'weekly-digest') {
        this.logger.log(
          'Weekly digest scheduler marker fired; report generation remains out of Phase 3 scope',
          AttachmentCleanupRegistrar.name,
        );
        return { marker: true };
      }
      if (job.name === 'expired-token-cleanup') {
        if (!this.prisma || !this.clock) {
          throw new Error('Token cleanup dependencies are unavailable');
        }
        const cutoff = this.clock.date();
        const [refreshTokens, resetTokens] = await this.prisma.$transaction([
          this.prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: cutoff } } }),
          this.prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: cutoff } } }),
        ]);
        this.logger.log(
          `Expired-token cleanup removed ${refreshTokens.count} refresh and ${resetTokens.count} reset tokens`,
          AttachmentCleanupRegistrar.name,
        );
        return { refreshTokens: refreshTokens.count, resetTokens: resetTokens.count };
      }
      if (job.name !== 'attachment-cleanup') return { skipped: true };
      const data = job.data as AttachmentCleanupJobData;
      if (!data.fileKey || typeof data.fileKey !== 'string') {
        throw new Error('Attachment cleanup job is missing fileKey');
      }
      await this.attachments.cleanupObject(data.fileKey);
      return { cleaned: true };
    });

    this.queues.onFailed(QUEUE_NAMES.SCHEDULER, (event) => {
      this.logger.error(
        JSON.stringify({
          event: 'attachment.cleanup.failed',
          queue: event.queue,
          jobId: event.jobId,
          failedReason: event.failedReason.slice(0, 200),
        }),
        AttachmentCleanupRegistrar.name,
      );
    });
  }
}
