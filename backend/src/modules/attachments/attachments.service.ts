import { BadRequestException, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { TaskAttachment } from '@prisma/client';
import { AppConfigService } from '../../config/app-config.service';
import { ClockService } from '../../common/services/clock.service';
import { CorrelationContextService } from '../../common/services/correlation-context.service';
import { Phase2AuditService } from '../../common/services/phase2-audit.service';
import { JsonLoggerService } from '../../common/utils/json-logger.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { createDomainEvent, DOMAIN_EVENTS } from '../../events/domain-events';
import { EventBusService } from '../../events/event-bus.service';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import { QueueRegistryService } from '../../queues/queue-registry.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { ProjectPolicyService } from '../projects/project-policy.service';
import { AttachmentMimeService } from './attachment-mime.service';
import { StorageService } from './storage.service';
import type {
  AttachmentDownloadResponseDto,
  AttachmentListResponseDto,
  ListAttachmentsDto,
} from './dto/attachment.dto';

export interface UploadedAttachmentFile {
  originalname: string;
  buffer: Buffer;
  size: number;
  mimetype?: string;
}

export interface AttachmentItem {
  id: string;
  taskId: string;
  uploadedBy: string;
  fileName: string;
  mimeType: string;
  sizeBytes: string;
  createdAt: Date;
}

const MAX_FILES_PER_REQUEST = 10;

function sanitizeFileName(value: string): string {
  const base = value.split(/[\\/]/).at(-1) ?? 'attachment';
  const cleaned = base
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 255);
  return cleaned || 'attachment';
}

@Injectable()
export class AttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly policy: ProjectPolicyService,
    private readonly mime: AttachmentMimeService,
    private readonly storage: StorageService,
    private readonly queues: QueueRegistryService,
    private readonly config: AppConfigService,
    private readonly clock: ClockService,
    private readonly audit: Phase2AuditService,
    private readonly correlation: CorrelationContextService,
    private readonly events: EventBusService,
    private readonly logger: JsonLoggerService,
  ) {}

  async upload(
    taskId: string,
    files: UploadedAttachmentFile[],
    actorId: string,
  ): Promise<AttachmentItem[]> {
    const { context } = await this.resolve(taskId, actorId);
    this.policy.assertCan(context.role, 'attachment.create');
    this.policy.assertWritable(context.status, context.role);
    if (!files || files.length === 0)
      throw new BadRequestException('At least one file is required');
    if (files.length > MAX_FILES_PER_REQUEST) {
      throw new BadRequestException('At most 10 files may be uploaded at once');
    }

    const prepared = files.map((file) => {
      if (!Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
        throw new BadRequestException('Attachment file is empty');
      }
      if (file.buffer.length !== file.size) {
        throw new BadRequestException('Attachment size could not be verified');
      }
      const detected = this.mime.detect(file.buffer);
      const fileName = sanitizeFileName(file.originalname ?? 'attachment');
      return {
        fileName,
        mimeType: detected.mimeType,
        sizeBytes: BigInt(file.buffer.length),
        key: this.storage.generateKey(detected.extension),
        buffer: file.buffer,
      };
    });

    const storedKeys: string[] = [];
    try {
      for (const file of prepared) {
        await this.storage.put(file.key, file.buffer);
        storedKeys.push(file.key);
      }
      const created = await this.prisma.$transaction(
        prepared.map((file) =>
          this.prisma.taskAttachment.create({
            data: {
              taskId,
              uploadedBy: actorId,
              fileName: file.fileName,
              fileKey: file.key,
              mimeType: file.mimeType,
              sizeBytes: file.sizeBytes,
            },
          }),
        ),
      );
      const newData: Record<string, unknown> = { taskId, count: created.length };
      this.audit.record('attachment.uploaded', {
        actorId,
        entityType: 'task_attachment',
        entityId: taskId,
        newData,
      });
      await this.publishAudit(
        actorId,
        context.projectId,
        created[0]?.id ?? taskId,
        'attachment',
        'attachment.uploaded',
        null,
        newData,
        taskId,
      );
      return created.map((item) => this.toItem(item));
    } catch (error: unknown) {
      await this.cleanupStoredKeys(storedKeys);
      throw error;
    }
  }

  async list(
    taskId: string,
    userId: string,
    query: ListAttachmentsDto,
  ): Promise<AttachmentListResponseDto> {
    await this.resolve(taskId, userId);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 50;
    const where = { taskId, deletedAt: null };
    const [attachments, total] = await this.prisma.$transaction([
      this.prisma.taskAttachment.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.taskAttachment.count({ where }),
    ]);
    return {
      items: attachments.map((item) => this.toItem(item)),
      meta: { total, page, pageSize },
    };
  }

  async download(attachmentId: string, userId: string): Promise<AttachmentDownloadResponseDto> {
    const attachment = await this.findActive(attachmentId);
    await this.resolve(attachment.taskId, userId);
    const ttl = this.configuredTtl();
    const expiresAt = Date.now() + ttl * 1000;
    const token = this.storage.createDownloadToken({
      attachmentId,
      userId,
      expiresAt,
    });
    const signed = await this.storage.signedUrl(attachment.fileKey, ttl);
    const downloadUrl =
      signed ?? `/api/attachments/${attachmentId}/content?token=${encodeURIComponent(token)}`;
    return {
      ...this.toItem(attachment),
      downloadUrl,
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  async content(
    attachmentId: string,
    userId: string,
    token: string,
  ): Promise<{ fileName: string; mimeType: string; stream: StreamableFile }> {
    const attachment = await this.findActive(attachmentId);
    await this.resolve(attachment.taskId, userId);
    const valid = this.storage.verifyDownloadToken(token, { attachmentId, userId });
    if (!valid) throw new BadRequestException('Download link is invalid or expired');
    const data = await this.storage.read(attachment.fileKey);
    return {
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      stream: new StreamableFile(data),
    };
  }

  async softDelete(attachmentId: string, actorId: string): Promise<void> {
    const attachment = await this.findActive(attachmentId);
    const { context } = await this.resolve(attachment.taskId, actorId);
    this.policy.assertCanDeleteAttachment(
      context.role,
      context.status,
      attachment.uploadedBy === actorId,
    );
    await this.prisma.taskAttachment.update({
      where: { id: attachmentId },
      data: { deletedAt: this.clock.date() },
    });
    const oldData: Record<string, unknown> = {
      taskId: attachment.taskId,
      fileName: attachment.fileName,
    };
    this.audit.record('attachment.deleted', {
      actorId,
      entityType: 'task_attachment',
      entityId: attachmentId,
      oldData,
    });
    await this.publishAudit(
      actorId,
      context.projectId,
      attachmentId,
      'attachment',
      'attachment.deleted',
      oldData,
      null,
      attachment.taskId,
    );
    await this.enqueueCleanup(attachment.fileKey);
  }

  /** Worker entry point. Deleting a missing object is intentionally a no-op. */
  async cleanupObject(fileKey: string): Promise<void> {
    await this.storage.delete(fileKey);
  }

  private configuredTtl(): number {
    return this.config.storage.signedUrlTtlSeconds;
  }

  private async enqueueCleanup(fileKey: string): Promise<void> {
    const delayHours = this.config.storage.cleanupDelayHours;
    const delay = Math.max(0, delayHours) * 60 * 60 * 1000;
    try {
      await this.queues.get(QUEUE_NAMES.SCHEDULER).add(
        'attachment-cleanup',
        { fileKey },
        {
          delay,
          attempts: 5,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: 100,
        },
      );
    } catch (error: unknown) {
      this.logger.warn(
        `Attachment cleanup could not be queued: ${error instanceof Error ? error.message : 'unknown error'}`,
        AttachmentsService.name,
      );
    }
  }

  private async cleanupStoredKeys(keys: string[]): Promise<void> {
    for (const key of keys) {
      try {
        await this.storage.delete(key);
      } catch (error: unknown) {
        this.logger.warn(
          `Orphaned object cleanup failed: ${error instanceof Error ? error.message : 'unknown error'}`,
          AttachmentsService.name,
        );
      }
    }
  }

  private async findActive(attachmentId: string): Promise<TaskAttachment> {
    const attachment = await this.prisma.taskAttachment.findFirst({
      where: { id: attachmentId, deletedAt: null },
    });
    if (!attachment) throw new NotFoundException('Attachment not found');
    return attachment;
  }

  private async resolve(taskId: string, userId: string) {
    const task = await this.prisma.task.findFirst({ where: { id: taskId, deletedAt: null } });
    if (!task) throw new NotFoundException('Task not found');
    const context = await this.access.context(task.projectId, userId);
    return { task, context };
  }

  private toItem(attachment: TaskAttachment): AttachmentItem {
    return {
      id: attachment.id,
      taskId: attachment.taskId,
      uploadedBy: attachment.uploadedBy,
      fileName: attachment.fileName,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes.toString(),
      createdAt: attachment.createdAt,
    };
  }

  private async publishAudit(
    actorId: string,
    projectId: string | null,
    entityId: string,
    module: string,
    action: string,
    oldData: Record<string, unknown> | null,
    newData: Record<string, unknown> | null,
    taskId: string | null,
  ): Promise<void> {
    await this.events.publishAsync(
      createDomainEvent(
        DOMAIN_EVENTS.AUDIT_RECORDED,
        {
          actorId,
          projectId,
          taskId,
          module,
          action,
          entityId,
          oldData,
          newData,
        },
        this.correlation.getId(),
      ),
    );
  }
}
