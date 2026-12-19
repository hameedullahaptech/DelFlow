import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Queue, QueueEvents, type Job, type JobsOptions } from 'bullmq';
import { JobStatus } from '@prisma/client';
import { AppConfigService } from '../config/app-config.service';
import { BullMQJobRecordingService } from './bullmq-job-recording.service';
import { createDefaultJobOptions } from '../common/constants/queue.constants';
import { redactJobPayload, replayJobPayload } from '../common/utils/job-redaction';
import { JsonLoggerService } from '../common/utils/json-logger.service';
import { QueueConnectionService } from '../modules/redis/queue-connection.service';
import { ALL_QUEUE_NAMES, type QueueName } from './queue.constants';

export interface FailedJobEvent {
  queue: QueueName;
  jobId: string;
  failedReason: string;
}

export type FailedJobHandler = (event: FailedJobEvent) => void | Promise<void>;

@Injectable()
export class QueueRegistryService implements OnModuleDestroy {
  private readonly queues = new Map<QueueName, Queue>();
  private readonly queueEvents = new Map<QueueName, QueueEvents>();
  private readonly defaults: JobsOptions;

  constructor(
    private readonly queueConnection: QueueConnectionService,
    private readonly config: AppConfigService,
    private readonly logger: JsonLoggerService,
    private readonly records: BullMQJobRecordingService,
  ) {
    this.defaults = createDefaultJobOptions(this.config.queue);
  }

  get(name: QueueName): Queue {
    const existing = this.queues.get(name);
    if (existing) return existing;

    const queue = new Queue(name, {
      connection: this.queueConnection.connection,
      defaultJobOptions: this.defaults,
    });
    this.queues.set(name, queue);
    return queue;
  }

  async add<TData, TResult = unknown>(
    name: QueueName,
    jobName: string,
    data: TData,
    options?: JobsOptions,
  ): Promise<Job<TData, TResult>> {
    const job = (await this.get(name).add(jobName, data, options)) as Job<TData, TResult>;
    try {
      await this.records.record({
        queueName: name,
        jobId: String(job.id),
        jobName,
        status: options?.delay ? JobStatus.delayed : JobStatus.waiting,
        payload: redactJobPayload(data),
        replayPayload: replayJobPayload(data),
        attemptsMade: 0,
      });
    } catch (error: unknown) {
      this.logger.warn(
        `Job metadata recording failed for ${name}/${jobName}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
        QueueRegistryService.name,
      );
    }
    return job;
  }

  getRegistered(): QueueName[] {
    return [...this.queues.keys()];
  }

  listConfigured(): readonly QueueName[] {
    return ALL_QUEUE_NAMES;
  }

  private events(name: QueueName): QueueEvents {
    const existing = this.queueEvents.get(name);
    if (existing) return existing;

    const events = new QueueEvents(name, { connection: this.queueConnection.connection });
    this.queueEvents.set(name, events);
    return events;
  }

  onFailed(name: QueueName, handler: FailedJobHandler): void {
    this.events(name).on('failed', (event) => {
      void handler({
        queue: name,
        jobId: event.jobId,
        failedReason: event.failedReason,
      });
    });
  }

  async getJobCounts(name: QueueName): Promise<Record<string, number>> {
    return this.get(name).getJobCounts();
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([
      ...[...this.queues.values()].map((queue) => queue.close()),
      ...[...this.queueEvents.values()].map((events) => events.close()),
    ]);
    this.queues.clear();
    this.queueEvents.clear();
    this.logger.log('BullMQ queue connections closed', QueueRegistryService.name);
  }
}
