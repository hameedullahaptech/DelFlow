import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { JobStatus } from '@prisma/client';
import { Worker, type Job } from 'bullmq';
import { AppConfigService } from '../config/app-config.service';
import { CorrelationContextService } from '../common/services/correlation-context.service';
import { redactJobPayload, replayJobPayload } from '../common/utils/job-redaction';
import { JsonLoggerService } from '../common/utils/json-logger.service';
import { redactLogString } from '../common/utils/safe-log-payload';
import { QueueConnectionService } from '../modules/redis/queue-connection.service';
import { BullMQJobRecordingService } from './bullmq-job-recording.service';
import { DeadLetterService } from './dead-letter.service';
import type { QueueName } from './queue.constants';

export type JobProcessor<TData = unknown, TResult = unknown> = (
  job: Job<TData, TResult>,
) => Promise<TResult>;

@Injectable()
export class WorkerManagerService implements OnModuleDestroy {
  private readonly workers = new Map<QueueName, Worker>();

  constructor(
    private readonly queueConnection: QueueConnectionService,
    private readonly config: AppConfigService,
    private readonly correlation: CorrelationContextService,
    private readonly logger: JsonLoggerService,
    private readonly records: BullMQJobRecordingService,
    private readonly deadLetters: DeadLetterService,
  ) {}

  /**
   * Business processors are registered by the owning module. Phase 0 registers none,
   * so no worker starts and no job is ever pretended to be processed.
   */
  registerProcessor<TData, TResult>(
    name: QueueName,
    processor: JobProcessor<TData, TResult>,
  ): void {
    if (this.workers.has(name)) {
      throw new Error(`A processor is already registered for queue: ${name}`);
    }

    const worker = new Worker<TData, TResult>(
      name,
      async (job) => {
        const data = job.data as { requestId?: unknown } | undefined;
        const requestId =
          typeof data?.requestId === 'string'
            ? data.requestId
            : (job.id ?? this.correlation.createId());
        const base = {
          queueName: name,
          jobId: String(job.id),
          jobName: job.name,
          payload: redactJobPayload(job.data),
          replayPayload: replayJobPayload(job.data),
        };
        await this.records.record({
          ...base,
          status: JobStatus.active,
          attemptsMade: job.attemptsMade,
        });
        try {
          const result = await this.correlation.runWithId(requestId, () => processor(job));
          await this.records.record({
            ...base,
            status: JobStatus.completed,
            result: redactJobPayload(result),
            attemptsMade: job.attemptsMade + 1,
          });
          return result;
        } catch (error: unknown) {
          const attempts = Math.max(job.attemptsMade + 1, 1);
          const configuredAttempts = job.opts.attempts ?? 1;
          const terminal = attempts >= configuredAttempts;
          const errorMessage =
            error instanceof Error
              ? redactLogString(error.message).slice(0, 2000)
              : 'unknown error';
          await this.records.record({
            ...base,
            status: terminal ? JobStatus.failed : JobStatus.delayed,
            error: errorMessage,
            attemptsMade: attempts,
          });

          if (terminal) {
            try {
              await this.deadLetters.publish({
                sourceQueue: name,
                sourceJobId: String(job.id),
                jobName: job.name,
                payload: job.data,
                error: errorMessage,
                attemptsMade: attempts,
              });
            } catch (deadLetterError: unknown) {
              this.logger.error(
                {
                  message: 'Dead-letter publication failed',
                  queue: name,
                  jobId: job.id,
                  error:
                    deadLetterError instanceof Error
                      ? redactLogString(deadLetterError.message)
                      : 'unknown error',
                },
                WorkerManagerService.name,
              );
            }
            this.logger.error(
              {
                message: 'Alert: job moved to dead-letter queue',
                queue: name,
                jobId: job.id,
                jobName: job.name,
                attemptsMade: attempts,
                requestId,
                error: errorMessage,
              },
              WorkerManagerService.name,
            );
          }
          throw error;
        }
      },
      {
        connection: this.queueConnection.connection,
        concurrency: this.config.queue.concurrency,
      },
    );

    worker.on('failed', (job, error) => {
      const data = job?.data as { requestId?: unknown } | undefined;
      const requestId =
        typeof data?.requestId === 'string'
          ? data.requestId
          : (job?.id ?? this.correlation.createId());
      this.logger.error(
        {
          message: 'Queue job failed',
          queue: name,
          jobId: job?.id,
          requestId,
          error: redactLogString(error.message),
        },
        WorkerManagerService.name,
      );
    });
    worker.on('error', (error: Error) => {
      this.logger.error(
        {
          message: 'Queue worker error',
          queue: name,
          error: redactLogString(error.message),
        },
        WorkerManagerService.name,
      );
    });

    this.workers.set(name, worker);
    this.logger.log(`Registered processor for queue ${name}`, WorkerManagerService.name);
  }

  getRegisteredProcessors(): QueueName[] {
    return [...this.workers.keys()];
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.workers.values()].map((worker) => worker.close()));
    this.workers.clear();
  }
}
