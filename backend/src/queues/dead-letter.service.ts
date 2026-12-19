import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Queue, type Job } from 'bullmq';
import { createHash } from 'node:crypto';
import { redactJobPayload, replayJobPayload } from '../common/utils/job-redaction';
import { JsonLoggerService } from '../common/utils/json-logger.service';
import { redactLogString } from '../common/utils/safe-log-payload';
import { QueueConnectionService } from '../modules/redis/queue-connection.service';
import { DEAD_LETTER_QUEUE, type QueueName } from './queue.constants';

function deadLetterJobId(sourceQueue: QueueName, sourceJobId: string): string {
  const suffix = /^[A-Za-z0-9_.-]+$/.test(sourceJobId)
    ? sourceJobId
    : createHash('sha256').update(sourceJobId).digest('hex').slice(0, 32);
  return `dlq_${sourceQueue}_${suffix}`;
}

interface DeadLetterPayload {
  sourceQueue: QueueName;
  sourceJobId: string;
  jobName: string;
  error: string;
  attemptsMade: number;
  failedAt: string;
  payload: Record<string, unknown>;
  replayPayload: Record<string, unknown>;
}

export interface DeadLetterInput {
  sourceQueue: QueueName;
  sourceJobId: string;
  jobName: string;
  payload: unknown;
  error: string;
  attemptsMade: number;
}

export interface DeadLetterItem {
  id: string;
  sourceQueue: QueueName;
  sourceJobId: string;
  jobName: string;
  error: string | null;
  attemptsMade: number;
  failedAt: string | null;
  payload: Record<string, unknown>;
}

export interface DeadLetterList {
  items: DeadLetterItem[];
  total: number;
}

/**
 * Terminal failures are persisted in bullmq_jobs and additionally published to
 * a dedicated BullMQ queue. No worker consumes this queue; it exists for admin
 * inspection. Replay remains the existing admin endpoint backed by bullmq_jobs.
 */
@Injectable()
export class DeadLetterService implements OnModuleDestroy {
  private queue?: Queue<DeadLetterPayload>;

  constructor(
    private readonly queueConnection: QueueConnectionService,
    private readonly logger: JsonLoggerService,
  ) {}

  private getQueue(): Queue<DeadLetterPayload> {
    if (!this.queue) {
      this.queue = new Queue<DeadLetterPayload>(DEAD_LETTER_QUEUE, {
        connection: this.queueConnection.connection,
        defaultJobOptions: {
          attempts: 1,
          removeOnComplete: false,
          removeOnFail: false,
        },
      });
    }
    return this.queue;
  }

  async publish(input: DeadLetterInput): Promise<void> {
    const payload: DeadLetterPayload = {
      sourceQueue: input.sourceQueue,
      sourceJobId: String(input.sourceJobId),
      jobName: input.jobName.slice(0, 200),
      error: redactLogString(input.error).slice(0, 2000),
      attemptsMade: input.attemptsMade,
      failedAt: new Date().toISOString(),
      payload: redactJobPayload(input.payload),
      replayPayload: replayJobPayload(input.payload),
    };

    // A stable BullMQ job id makes repeated terminal-failure events idempotent.
    // Unsafe characters are hashed so source IDs containing ':' cannot break publication.
    await this.getQueue().add('dead-letter', payload, {
      jobId: deadLetterJobId(input.sourceQueue, payload.sourceJobId),
      attempts: 1,
    });
  }

  async list(limit = 50): Promise<DeadLetterList> {
    const take = Math.min(Math.max(limit, 1), 100);
    const queue = this.getQueue();
    const [jobs, counts] = await Promise.all([
      queue.getJobs(['waiting', 'completed'], 0, take - 1, false),
      queue.getJobCounts(),
    ]);

    return {
      items: jobs.map((job: Job<DeadLetterPayload>) => {
        const data = job.data;
        return {
          id: String(job.id),
          sourceQueue: data.sourceQueue,
          sourceJobId: data.sourceJobId,
          jobName: data.jobName,
          error: data.error?.slice(0, 500) ?? null,
          attemptsMade: data.attemptsMade ?? 0,
          failedAt: data.failedAt ?? null,
          // Replay data is deliberately excluded from the admin inspection view.
          payload: redactJobPayload(data.payload ?? {}),
        };
      }),
      total: Object.values(counts).reduce((sum, count) => sum + count, 0),
    };
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.queue) return;
    await this.queue.close();
    this.queue = undefined;
    this.logger.log('Dead-letter queue connection closed', DeadLetterService.name);
  }
}
