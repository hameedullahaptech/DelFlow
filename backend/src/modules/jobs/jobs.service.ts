import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { JobStatus } from '@prisma/client';
import { CorrelationContextService } from '../../common/services/correlation-context.service';
import { createDomainEvent, DOMAIN_EVENTS } from '../../events/domain-events';
import { EventBusService } from '../../events/event-bus.service';
import { ALL_QUEUE_NAMES, type QueueName } from '../../queues/queue.constants';
import {
  BullMQJobRecordingService,
  type FailedJobRecord,
} from '../../queues/bullmq-job-recording.service';
import { DeadLetterService, type DeadLetterList } from '../../queues/dead-letter.service';
import { QueueRegistryService } from '../../queues/queue-registry.service';

const IDEMPOTENCY_WINDOW_MS = 5 * 60 * 1000;
const RETRYABLE_QUEUES: readonly QueueName[] = ['email', 'notifications', 'reminders', 'scheduler'];

function isQueueName(value: string): value is QueueName {
  return (ALL_QUEUE_NAMES as readonly string[]).includes(value);
}

@Injectable()
export class JobsService {
  constructor(
    private readonly records: BullMQJobRecordingService,
    private readonly queues: QueueRegistryService,
    private readonly events: EventBusService,
    private readonly correlation: CorrelationContextService,
    private readonly deadLetters: DeadLetterService,
  ) {}

  async listDeadLetter(limit = 50): Promise<DeadLetterList> {
    return this.deadLetters.list(limit);
  }

  async listFailed(
    queueName?: string,
    limit = 50,
  ): Promise<{ items: FailedJobRecord[]; total: number }> {
    if (queueName && !isQueueName(queueName)) {
      throw new BadRequestException('Unknown queue name');
    }
    return this.records.listFailed(queueName, limit);
  }

  async retry(id: string, actorId: string): Promise<{ retried: boolean }> {
    const record = await this.records.findById(id);
    if (!record) throw new NotFoundException('Failed job not found');
    // A successful replay changes the stored status, so the recent-retry check
    // must precede the failed-status check for repeated admin requests.
    if (record.retriedAt && Date.now() - record.retriedAt.getTime() < IDEMPOTENCY_WINDOW_MS) {
      return { retried: false };
    }
    if (record.status !== JobStatus.failed) {
      throw new NotFoundException('Failed job not found');
    }
    if (!isQueueName(record.queueName) || !RETRYABLE_QUEUES.includes(record.queueName)) {
      throw new BadRequestException('This queue cannot be replayed');
    }
    if (!record.replayPayload || typeof record.replayPayload !== 'object') {
      throw new BadRequestException('The original job payload is no longer replayable');
    }

    await this.queues.add(record.queueName, record.jobName, record.replayPayload, {
      attempts: 5,
      backoff: { type: 'exponential', delay: 2000 },
    });
    await this.records.markRetried(id);

    await this.events.publishAsync(
      createDomainEvent(
        DOMAIN_EVENTS.AUDIT_RECORDED,
        {
          actorId,
          projectId: null,
          taskId: null,
          module: 'jobs',
          action: 'job.retried',
          entityId: id,
          oldData: { status: 'failed' },
          newData: { status: 'waiting', queueName: record.queueName },
        },
        this.correlation.getId(),
      ),
    );
    return { retried: true };
  }
}
