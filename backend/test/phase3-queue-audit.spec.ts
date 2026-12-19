import { EventEmitter } from 'node:events';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { JobStatus } from '@prisma/client';
import { Queue, Worker } from 'bullmq';
import type { AppConfigService } from '../src/config/app-config.service';
import type { CorrelationContextService } from '../src/common/services/correlation-context.service';
import type { JsonLoggerService } from '../src/common/utils/json-logger.service';
import {
  jobRecordKey,
  redactJobPayload,
  replayJobPayload,
} from '../src/common/utils/job-redaction';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import { createDomainEvent, DOMAIN_EVENTS } from '../src/events/domain-events';
import { EventBusService } from '../src/events/event-bus.service';
import { AuditEventListener } from '../src/modules/audit/audit.listener';
import { AuditService } from '../src/modules/audit/audit.service';
import { JobsController } from '../src/modules/jobs/jobs.controller';
import { JobsService } from '../src/modules/jobs/jobs.service';
import type { QueueConnectionService } from '../src/modules/redis/queue-connection.service';
import { BullMQJobRecordingService } from '../src/queues/bullmq-job-recording.service';
import { DeadLetterService, type DeadLetterList } from '../src/queues/dead-letter.service';
import { QueueRegistryService } from '../src/queues/queue-registry.service';
import { WorkerManagerService } from '../src/queues/worker-manager.service';
import { CronRegistrationService } from '../src/workers/cron-registration.service';

jest.mock('bullmq', () => ({
  Queue: jest.fn(),
  QueueEvents: jest.fn(),
  Worker: jest.fn(),
}));

const JOB_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_ID = '22222222-2222-4222-8222-222222222222';

function loggerMock(): JsonLoggerService {
  return {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  } as unknown as JsonLoggerService;
}

function configMock(): AppConfigService {
  return {
    queue: { retryAttempts: 5, backoffDelayMs: 2000, concurrency: 2 },
  } as AppConfigService;
}

function correlationMock(): CorrelationContextService {
  return {
    createId: jest.fn(() => 'generated-request'),
    getId: jest.fn(() => 'request-1'),
    runWithId: jest.fn(async (_id: string, callback: () => unknown) => callback()),
  } as unknown as CorrelationContextService;
}

function jobRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: JOB_ID,
    queueName: 'email',
    bullmqJobId: `email:${JOB_ID}`,
    jobName: 'notification',
    status: JobStatus.failed,
    payload: { title: 'Task', redacted: true },
    replayPayload: { to: 'user@example.com', title: 'Task' },
    result: null,
    error: 'SMTP unavailable',
    attemptsMade: 5,
    retriedAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T01:00:00.000Z'),
    ...overrides,
  };
}

describe('job payload redaction', () => {
  it('removes addresses and secrets from admin-visible payloads', () => {
    const payload = {
      to: 'user@example.com',
      email: 'user@example.com',
      password: 'hunter2',
      token: 'secret-token',
      title: 'Task',
    };
    expect(redactJobPayload(payload)).toEqual({ title: 'Task' });
    expect(jobRecordKey('email', 'job-1')).toBe('email:job-1');
  });

  it('retains recipient identifiers but not credentials in replay payloads', () => {
    const replay = replayJobPayload({
      to: 'user@example.com',
      password: 'hunter2',
      fileKey: 'private/key',
      nested: { authorization: 'Bearer secret', taskId: 'task-1' },
      tags: ['a', 'b'],
    });
    expect(replay).toEqual({
      to: 'user@example.com',
      nested: { taskId: 'task-1' },
      tags: ['a', 'b'],
    });
    expect(replayJobPayload('scalar')).toEqual({});
  });
});

describe('DeadLetterService', () => {
  function harness() {
    const queue = Object.assign(new EventEmitter(), {
      add: jest.fn(async () => ({ id: 'dead-letter-1' })),
      getJobs: jest.fn(async () => []),
      getJobCounts: jest.fn(async () => ({ waiting: 1 })),
      close: jest.fn(async () => undefined),
    });
    (Queue as unknown as jest.Mock).mockImplementation(() => queue);
    const service = new DeadLetterService(
      { connection: {} } as unknown as QueueConnectionService,
      loggerMock(),
    );
    return { service, queue };
  }

  it('publishes a bounded, replay-safe, idempotent dead-letter message', async () => {
    const h = harness();
    await h.service.publish({
      sourceQueue: 'email',
      sourceJobId: JOB_ID,
      jobName: 'notification',
      payload: {
        to: 'user@example.com',
        password: 'hunter2',
        title: 'Task',
      },
      error: 'x'.repeat(3000),
      attemptsMade: 5,
    });

    expect(h.queue.add).toHaveBeenCalledWith(
      'dead-letter',
      expect.objectContaining({
        sourceQueue: 'email',
        sourceJobId: JOB_ID,
        attemptsMade: 5,
      }),
      expect.objectContaining({ jobId: `dlq_email_${JOB_ID}`, attempts: 1 }),
    );
    const data = (h.queue.add as jest.Mock).mock.calls[0][1] as {
      error: string;
      payload: Record<string, unknown>;
      replayPayload: Record<string, unknown>;
    };
    expect(data.error).toHaveLength(2000);
    expect(data.payload).toEqual({ title: 'Task' });
    expect(data.replayPayload).toHaveProperty('to', 'user@example.com');
    expect(data.replayPayload).not.toHaveProperty('password');
  });

  it('lists redacted inspection data without replay credentials or addresses', async () => {
    const h = harness();
    (h.queue.getJobs as jest.Mock).mockResolvedValueOnce([
      {
        id: 'dead-letter-1',
        data: {
          sourceQueue: 'email',
          sourceJobId: JOB_ID,
          jobName: 'notification',
          error: 'SMTP unavailable',
          attemptsMade: 5,
          failedAt: '2026-11-29T00:00:00.000Z',
          payload: { title: 'Task' },
          replayPayload: { to: 'user@example.com', password: 'hunter2' },
        },
      },
    ]);

    const result = await h.service.list(10);
    expect(result.total).toBe(1);
    expect(result.items[0]).toMatchObject({
      id: 'dead-letter-1',
      sourceQueue: 'email',
      sourceJobId: JOB_ID,
      error: 'SMTP unavailable',
    });
    expect(result.items[0]).not.toHaveProperty('replayPayload');
    expect(result.items[0].payload).not.toHaveProperty('to');

    await h.service.onModuleDestroy();
    expect(h.queue.close).toHaveBeenCalled();
  });
});

describe('BullMQJobRecordingService', () => {
  function harness() {
    const prisma = {
      bullMQJobRecord: {
        upsert: jest.fn(async (_args: unknown) => jobRecord()),
        findUnique: jest.fn(async (): Promise<unknown> => jobRecord()),
        findMany: jest.fn(async (): Promise<unknown[]> => [jobRecord()]),
        count: jest.fn(async () => 1),
        update: jest.fn(async () => jobRecord()),
      },
      $transaction: jest.fn(async (items: unknown[]) => Promise.all(items)),
    };
    return {
      service: new BullMQJobRecordingService(prisma as unknown as PrismaService),
      prisma,
    };
  }

  it('uses a stable key and preserves replay data on lifecycle updates', async () => {
    const h = harness();
    await h.service.record({
      queueName: 'email',
      jobId: JOB_ID,
      jobName: 'notification-job',
      status: JobStatus.waiting,
      payload: { title: 'Task' },
      replayPayload: { to: 'user@example.com' },
      result: { prepared: true },
    });
    const call = h.prisma.bullMQJobRecord.upsert.mock.calls[0][0] as {
      where: Record<string, unknown>;
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    };
    expect(call.where).toEqual({ bullmqJobId: `email:${JOB_ID}` });
    expect(call.create.replayPayload).toEqual({ to: 'user@example.com' });
    expect(call.update.result).toEqual({ prepared: true });
    expect(call.update).not.toHaveProperty('replayPayload');
  });

  it('maps stored records to replayable and redacted admin views', async () => {
    const h = harness();
    await expect(h.service.findById(JOB_ID)).resolves.toMatchObject({
      id: JOB_ID,
      jobId: JOB_ID,
      replayPayload: { to: 'user@example.com' },
    });
    h.prisma.bullMQJobRecord.findUnique.mockResolvedValueOnce(null);
    await expect(h.service.findById(JOB_ID)).resolves.toBeNull();

    await expect(h.service.listFailed('email', 500)).resolves.toMatchObject({
      total: 1,
      items: [
        expect.objectContaining({ jobId: JOB_ID, payload: { title: 'Task', redacted: true } }),
      ],
    });
    expect(h.prisma.bullMQJobRecord.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        take: 100,
        where: { status: JobStatus.failed, queueName: 'email' },
      }),
    );
    await h.service.listFailed(undefined, 0);
    expect(h.prisma.bullMQJobRecord.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ take: 1, where: { status: JobStatus.failed } }),
    );

    h.prisma.bullMQJobRecord.findMany.mockResolvedValueOnce([jobRecord({ error: null })]);
    await expect(h.service.listFailed()).resolves.toMatchObject({
      items: [expect.objectContaining({ error: null })],
    });
    expect(h.prisma.bullMQJobRecord.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ take: 50, where: { status: JobStatus.failed } }),
    );
  });

  it('marks a job retried without retaining the failure', async () => {
    const h = harness();
    await h.service.markRetried(JOB_ID);
    expect(h.prisma.bullMQJobRecord.update).toHaveBeenCalledWith({
      where: { id: JOB_ID },
      data: { retriedAt: expect.any(Date), status: JobStatus.waiting, error: null },
    });
  });
});

describe('QueueRegistryService', () => {
  function harness() {
    const queue = Object.assign(new EventEmitter(), {
      add: jest.fn(async () => ({ id: JOB_ID })),
      getJobCounts: jest.fn(async () => ({ waiting: 1 })),
      close: jest.fn(async () => undefined),
    });
    const queueEvents = Object.assign(new EventEmitter(), {
      close: jest.fn(async () => undefined),
    });
    const records = { record: jest.fn(async () => undefined) };
    const service = new QueueRegistryService(
      { connection: {} } as unknown as QueueConnectionService,
      configMock(),
      loggerMock(),
      records as unknown as BullMQJobRecordingService,
    );
    const internals = service as unknown as {
      queues: Map<string, unknown>;
      queueEvents: Map<string, unknown>;
    };
    internals.queues.set('email', queue);
    internals.queueEvents.set('email', queueEvents);
    return { service, queue, queueEvents, records };
  }

  it('records delayed jobs with separate redacted and replay payloads', async () => {
    const h = harness();
    await h.service.add(
      'email',
      'notification',
      {
        to: 'user@example.com',
        password: 'hunter2',
        title: 'Task',
      },
      { delay: 1000 },
    );
    expect(h.queue.add).toHaveBeenCalledWith(
      'notification',
      expect.objectContaining({ to: 'user@example.com', password: 'hunter2', title: 'Task' }),
      { delay: 1000 },
    );
    expect(h.records.record).toHaveBeenCalledWith(
      expect.objectContaining({
        queueName: 'email',
        jobId: JOB_ID,
        status: JobStatus.delayed,
        payload: { title: 'Task' },
        replayPayload: { to: 'user@example.com', title: 'Task' },
      }),
    );
  });

  it('records immediate jobs as waiting and survives recording failures', async () => {
    const h = harness();
    await h.service.add('email', 'notification', { title: 'Task' });
    expect(h.records.record).toHaveBeenCalledWith(
      expect.objectContaining({ status: JobStatus.waiting }),
    );

    h.records.record.mockRejectedValueOnce(new Error('database down'));
    await expect(h.service.add('email', 'notification', { title: 'Task' })).resolves.toMatchObject({
      id: JOB_ID,
    });
    const logger = (h.service as unknown as { logger: JsonLoggerService }).logger;
    expect(logger.warn).toHaveBeenCalled();
  });

  it('reuses registered queues, reports counts and closes connections', async () => {
    const h = harness();
    expect(h.service.get('email')).toBe(h.queue);
    expect(h.service.getRegistered()).toEqual(['email']);
    expect(h.service.listConfigured()).toContain('notifications');
    await expect(h.service.getJobCounts('email')).resolves.toEqual({ waiting: 1 });

    const failed = jest.fn();
    h.service.onFailed('email', failed);
    h.queueEvents.emit('failed', { jobId: JOB_ID, failedReason: 'SMTP unavailable' });
    expect(failed).toHaveBeenCalledWith({
      queue: 'email',
      jobId: JOB_ID,
      failedReason: 'SMTP unavailable',
    });

    await h.service.onModuleDestroy();
    expect(h.queue.close).toHaveBeenCalled();
    expect(h.queueEvents.close).toHaveBeenCalled();
    expect(h.service.getRegistered()).toEqual([]);
  });
});

describe('WorkerManagerService', () => {
  function harness() {
    const worker = Object.assign(new EventEmitter(), {
      close: jest.fn(async () => undefined),
    });
    let processor: ((job: unknown) => Promise<unknown>) | undefined;
    (Worker as unknown as jest.Mock).mockImplementation(
      (_name: string, callback: (job: unknown) => Promise<unknown>) => {
        processor = callback;
        return worker;
      },
    );
    const records = { record: jest.fn(async () => undefined) };
    const deadLetters = {
      publish: jest.fn(async () => undefined),
      list: jest.fn(async (): Promise<DeadLetterList> => ({ items: [], total: 0 })),
    };
    const service = new WorkerManagerService(
      { connection: {} } as unknown as QueueConnectionService,
      configMock(),
      correlationMock(),
      loggerMock(),
      records as unknown as BullMQJobRecordingService,
      deadLetters as unknown as DeadLetterService,
    );
    return { service, worker, records, deadLetters, getProcessor: () => processor! };
  }

  function job(overrides: Record<string, unknown> = {}) {
    return {
      id: JOB_ID,
      name: 'notification',
      data: { requestId: 'request-1', to: 'user@example.com', password: 'hunter2' },
      attemptsMade: 0,
      opts: { attempts: 5 },
      ...overrides,
    };
  }

  it('records active and completed states with redacted metadata', async () => {
    const h = harness();
    const businessProcessor = jest.fn(async () => ({ prepared: true }));
    h.service.registerProcessor('email', businessProcessor);
    expect(h.service.getRegisteredProcessors()).toEqual(['email']);

    await expect(h.getProcessor()(job())).resolves.toEqual({ prepared: true });
    expect(h.records.record).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        status: JobStatus.active,
        payload: expect.not.objectContaining({ to: expect.anything() }),
        replayPayload: expect.objectContaining({ to: 'user@example.com' }),
      }),
    );
    expect(h.records.record).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ status: JobStatus.completed, result: { prepared: true } }),
    );
    const correlation = (h.service as unknown as { correlation: CorrelationContextService })
      .correlation;
    expect(correlation.runWithId).toHaveBeenCalledWith('request-1', expect.any(Function));
  });

  it('records retryable and terminal failures without exposing credentials', async () => {
    const h = harness();
    const failing = jest.fn(async () => {
      throw new Error('SMTP unavailable');
    });
    h.service.registerProcessor('email', failing);
    await expect(h.getProcessor()(job({ attemptsMade: 1 }))).rejects.toThrow('SMTP unavailable');
    expect(h.records.record).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: JobStatus.delayed, attemptsMade: 2 }),
    );

    await expect(h.getProcessor()(job({ attemptsMade: 4 }))).rejects.toThrow();
    expect(h.records.record).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: JobStatus.failed, attemptsMade: 5 }),
    );
  });

  it('publishes only terminal failures to the dead-letter queue and alerts', async () => {
    const h = harness();
    h.service.registerProcessor(
      'email',
      jest.fn(async () => {
        throw new Error('SMTP unavailable');
      }),
    );

    await expect(h.getProcessor()(job({ attemptsMade: 1, opts: { attempts: 3 } }))).rejects.toThrow(
      'SMTP unavailable',
    );
    expect(h.deadLetters.publish).not.toHaveBeenCalled();

    await expect(h.getProcessor()(job({ attemptsMade: 2, opts: { attempts: 3 } }))).rejects.toThrow(
      'SMTP unavailable',
    );
    expect(h.deadLetters.publish).toHaveBeenCalledTimes(1);
    expect(h.deadLetters.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        sourceQueue: 'email',
        sourceJobId: JOB_ID,
        jobName: 'notification',
        attemptsMade: 3,
        error: 'SMTP unavailable',
        payload: expect.objectContaining({ to: 'user@example.com', password: 'hunter2' }),
      }),
    );
    const logger = (h.service as unknown as { logger: JsonLoggerService }).logger;
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Alert: job moved to dead-letter queue' }),
      WorkerManagerService.name,
    );
  });

  it('keeps the original failure when dead-letter publication fails', async () => {
    const h = harness();
    (h.deadLetters.publish as jest.Mock).mockRejectedValueOnce(new Error('redis down'));
    h.service.registerProcessor(
      'email',
      jest.fn(async () => {
        throw new Error('SMTP unavailable');
      }),
    );
    await expect(h.getProcessor()(job({ attemptsMade: 0, opts: { attempts: 1 } }))).rejects.toThrow(
      'SMTP unavailable',
    );
    const logger = (h.service as unknown as { logger: JsonLoggerService }).logger;
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Dead-letter publication failed' }),
      WorkerManagerService.name,
    );
  });

  it('rejects duplicate processors, logs worker errors and closes workers', async () => {
    const h = harness();
    h.service.registerProcessor(
      'email',
      jest.fn(async () => undefined),
    );
    expect(() =>
      h.service.registerProcessor(
        'email',
        jest.fn(async () => undefined),
      ),
    ).toThrow(/already registered/);
    const logger = (h.service as unknown as { logger: JsonLoggerService }).logger;
    h.worker.emit('failed', job(), new Error('SMTP unavailable'));
    h.worker.emit('error', new Error('connection lost'));
    expect(logger.error).toHaveBeenCalledTimes(2);

    await h.service.onModuleDestroy();
    expect(h.worker.close).toHaveBeenCalled();
    expect(h.service.getRegisteredProcessors()).toEqual([]);
  });

  it('falls back to the job id or generated correlation id when headers are absent', async () => {
    const h = harness();
    h.service.registerProcessor(
      'email',
      jest.fn(async () => ({ prepared: true })),
    );
    const correlation = (h.service as unknown as { correlation: CorrelationContextService })
      .correlation;
    await h.getProcessor()(job({ id: 'job-2', data: undefined }));
    expect(correlation.runWithId).toHaveBeenCalledWith('job-2', expect.any(Function));

    await h.getProcessor()(job({ id: undefined, data: { password: 'hunter2' }, opts: {} }));
    expect(correlation.runWithId).toHaveBeenLastCalledWith(
      'generated-request',
      expect.any(Function),
    );
  });

  it('uses default attempts and logs non-Error processor failures', async () => {
    const h = harness();
    h.service.registerProcessor('email', async () => {
      throw 'queue down';
    });
    await expect(h.getProcessor()(job({ opts: {} }))).rejects.toEqual('queue down');
    expect(h.records.record).toHaveBeenLastCalledWith(
      expect.objectContaining({
        status: JobStatus.failed,
        error: 'unknown error',
        attemptsMade: 1,
      }),
    );
  });

  it('redacts queue failure logs and falls back when request metadata is absent', async () => {
    const h = harness();
    (h.deadLetters.publish as jest.Mock).mockRejectedValueOnce('offline');
    h.service.registerProcessor('email', async () => {
      throw new Error('secret-password=abc123');
    });
    await expect(h.getProcessor()(job({ opts: {} }))).rejects.toThrow('secret-password=abc123');

    const logger = (h.service as unknown as { logger: JsonLoggerService }).logger;
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Dead-letter publication failed',
        error: 'unknown error',
      }),
      WorkerManagerService.name,
    );
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Alert: job moved to dead-letter queue',
        requestId: 'request-1',
        error: 'secret-password=[REDACTED]',
      }),
      WorkerManagerService.name,
    );

    h.worker.emit('failed', { id: 'job-9', data: undefined }, new Error('secret-password=abc123'));
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Queue job failed',
        requestId: 'job-9',
        error: 'secret-password=[REDACTED]',
      }),
      WorkerManagerService.name,
    );

    h.worker.emit('failed', undefined, new Error('connection lost'));
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Queue job failed',
        jobId: undefined,
        requestId: 'generated-request',
      }),
      WorkerManagerService.name,
    );
  });
});

describe('JobsService and controller', () => {
  function harness() {
    const records = {
      listFailed: jest.fn(async () => ({
        items: [
          {
            ...jobRecord(),
            jobId: JOB_ID,
            payload: { to: 'user@example.com', title: 'Task' },
          },
        ],
        total: 1,
      })),
      findById: jest.fn(async (): Promise<unknown> => jobRecord()),
      markRetried: jest.fn(async () => undefined),
    };
    const queues = { add: jest.fn(async () => ({ id: JOB_ID })) };
    const events = { publishAsync: jest.fn(async () => undefined) };
    const deadLetters = {
      list: jest.fn(
        async (): Promise<DeadLetterList> => ({
          items: [
            {
              id: 'dead-letter-1',
              sourceQueue: 'email',
              sourceJobId: JOB_ID,
              jobName: 'notification',
              error: 'SMTP unavailable',
              attemptsMade: 5,
              failedAt: '2026-11-29T00:00:00.000Z',
              payload: { title: 'Task' },
            },
          ],
          total: 1,
        }),
      ),
    };
    const correlation = correlationMock();
    const service = new JobsService(
      records as unknown as BullMQJobRecordingService,
      queues as unknown as QueueRegistryService,
      events as unknown as EventBusService,
      correlation,
      deadLetters as unknown as DeadLetterService,
    );
    return { service, records, queues, events, correlation, deadLetters };
  }

  it('validates queue filters and delegates listing', async () => {
    const h = harness();
    await expect(h.service.listFailed('email', 10)).resolves.toMatchObject({ total: 1 });
    await expect(h.service.listFailed('unknown')).rejects.toThrow(BadRequestException);
  });

  it('delegates dead-letter inspection to the dedicated queue service', async () => {
    const h = harness();
    await expect(h.service.listDeadLetter(10)).resolves.toMatchObject({ total: 1 });
    expect(h.deadLetters.list).toHaveBeenCalledWith(10);
  });

  it('replays the internal payload with stable attempts and emits an audit event', async () => {
    const h = harness();
    await expect(h.service.retry(JOB_ID, ADMIN_ID)).resolves.toEqual({ retried: true });
    expect(h.queues.add).toHaveBeenCalledWith(
      'email',
      'notification',
      {
        to: 'user@example.com',
        title: 'Task',
      },
      {
        attempts: 5,
        backoff: { type: 'exponential', delay: 2000 },
      },
    );
    expect(h.records.markRetried).toHaveBeenCalledWith(JOB_ID);
    expect(h.events.publishAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        type: DOMAIN_EVENTS.AUDIT_RECORDED,
        correlationId: 'request-1',
        payload: expect.objectContaining({ actorId: ADMIN_ID, action: 'job.retried' }),
      }),
    );
  });

  it('is idempotent within five minutes', async () => {
    const h = harness();
    h.records.findById.mockResolvedValueOnce(
      jobRecord({ retriedAt: new Date(Date.now() - 60_000) }),
    );
    await expect(h.service.retry(JOB_ID, ADMIN_ID)).resolves.toEqual({ retried: false });
    h.records.findById.mockResolvedValueOnce(
      jobRecord({ status: JobStatus.waiting, retriedAt: new Date(Date.now() - 60_000) }),
    );
    await expect(h.service.retry(JOB_ID, ADMIN_ID)).resolves.toEqual({ retried: false });
    expect(h.queues.add).not.toHaveBeenCalled();
  });

  it('rejects missing, non-retryable and non-replayable records', async () => {
    const h = harness();
    h.records.findById.mockResolvedValueOnce(null);
    await expect(h.service.retry(JOB_ID, ADMIN_ID)).rejects.toThrow(NotFoundException);

    h.records.findById.mockResolvedValueOnce(jobRecord({ status: JobStatus.completed }));
    await expect(h.service.retry(JOB_ID, ADMIN_ID)).rejects.toThrow(NotFoundException);

    h.records.findById.mockResolvedValueOnce(jobRecord({ queueName: 'attachments' }));
    await expect(h.service.retry(JOB_ID, ADMIN_ID)).rejects.toThrow(BadRequestException);

    h.records.findById.mockResolvedValueOnce(jobRecord({ replayPayload: null }));
    await expect(h.service.retry(JOB_ID, ADMIN_ID)).rejects.toThrow(/no longer replayable/);
  });

  it('never returns payloads or addresses from the admin controller', async () => {
    const h = harness();
    const controller = new JobsController(h.service);
    await expect(controller.listFailed({ limit: 10 } as never)).resolves.toEqual({
      items: [
        {
          id: JOB_ID,
          queueName: 'email',
          jobId: JOB_ID,
          jobName: 'notification',
          error: 'SMTP unavailable',
          attemptsMade: 5,
          retriedAt: null,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      ],
      meta: { total: 1, page: 1, pageSize: 10 },
    });
    await expect(controller.listDeadLetter({ limit: 10 } as never)).resolves.toEqual({
      items: [
        {
          id: 'dead-letter-1',
          sourceQueue: 'email',
          sourceJobId: JOB_ID,
          jobName: 'notification',
          error: 'SMTP unavailable',
          attemptsMade: 5,
          failedAt: '2026-11-29T00:00:00.000Z',
          payload: { title: 'Task' },
        },
      ],
      meta: { total: 1, page: 1, pageSize: 10 },
    });
    const retrySpy = jest.spyOn(h.service, 'retry').mockResolvedValue({ retried: true });
    await controller.retry(JOB_ID, { id: ADMIN_ID } as never);
    expect(retrySpy).toHaveBeenCalledWith(JOB_ID, ADMIN_ID);
  });
});

describe('AuditService and listener', () => {
  function harness() {
    const prisma = {
      auditLog: { create: jest.fn(async (_args: { data: Record<string, unknown> }) => undefined) },
    };
    const correlation = correlationMock();
    const logger = loggerMock();
    return {
      service: new AuditService(prisma as unknown as PrismaService, correlation, logger),
      prisma,
      logger,
    };
  }

  it('persists sanitized, bounded audit data with request context', async () => {
    const h = harness();
    await h.service.log({
      actorId: ADMIN_ID,
      projectId: 'project-1',
      taskId: 'task-1',
      module: 'task_comment',
      action: 'comment.created',
      entityId: 'comment-1',
      ipAddress: '127.0.0.1',
      oldData: { password: 'hunter2', title: 'old' },
      newData: {
        token: 'secret',
        nested: { authorization: 'Bearer x', title: 'new' },
        tags: ['a', 'b'],
        long: 'x'.repeat(300),
      },
    });
    const data = h.prisma.auditLog.create.mock.calls[0][0].data as {
      userId: string;
      projectId: string;
      taskId: string;
      requestId: string;
      ipAddress: string;
      oldData: Record<string, unknown>;
      newData: Record<string, unknown>;
    };
    expect(data).toMatchObject({
      userId: ADMIN_ID,
      projectId: 'project-1',
      taskId: 'task-1',
      requestId: 'request-1',
      ipAddress: '127.0.0.1',
    });
    expect(data.newData.nested).toEqual({ title: 'new' });
    expect(data.oldData).toEqual({ title: 'old' });
    expect(data.newData.long).toHaveLength(200);
  });

  it('logs write failures without failing the caller', async () => {
    const h = harness();
    h.prisma.auditLog.create.mockRejectedValueOnce(new Error('database down'));
    await expect(
      h.service.log({ module: 'task', action: 'task.updated', entityId: 'task-1' }),
    ).resolves.toBeUndefined();
    expect(h.logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Durable audit write failed' }),
      AuditService.name,
    );
  });

  it('truncates deep values and tolerates missing request context', async () => {
    const prisma = {
      auditLog: { create: jest.fn(async (_args: { data: Record<string, unknown> }) => undefined) },
    };
    const logger = loggerMock();
    const service = new AuditService(
      prisma as unknown as PrismaService,
      { getId: jest.fn(() => null) } as unknown as CorrelationContextService,
      logger,
    );
    await service.log({
      module: 'task',
      action: 'task.updated',
      entityId: 'task-1',
      oldData: null,
      newData: {
        deep: { a: { b: { c: { d: 'secret' } } } },
        callback: () => undefined,
      },
    });
    const data = prisma.auditLog.create.mock.calls[0][0].data as {
      requestId: string | null;
      oldData: unknown;
      newData: Record<string, unknown>;
    };
    expect(data.requestId).toBeNull();
    expect((data.newData.deep as { a: { b: { c: unknown } } }).a.b.c).toBe('[truncated]');
    expect(typeof data.newData.callback).toBe('string');
  });

  it('writes audit events from the event bus and unsubscribes on destroy', async () => {
    const events = new EventBusService();
    const audit = { log: jest.fn(async () => undefined) };
    const listener = new AuditEventListener(events, audit as unknown as AuditService);
    listener.onApplicationBootstrap();
    expect(events.listenerCount(DOMAIN_EVENTS.AUDIT_RECORDED)).toBe(1);
    await events.publishAsync(
      createDomainEvent(DOMAIN_EVENTS.AUDIT_RECORDED, {
        module: 'jobs',
        action: 'job.retried',
        entityId: JOB_ID,
      }),
    );
    expect(audit.log).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'job.retried', entityId: JOB_ID }),
    );
    listener.onModuleDestroy();
    expect(events.listenerCount(DOMAIN_EVENTS.AUDIT_RECORDED)).toBe(0);
  });
});

describe('EventBusService', () => {
  it('awaits asynchronous listeners and supports unsubscription', async () => {
    const bus = new EventBusService();
    const completed: string[] = [];
    const unsubscribe = bus.subscribeAsync('test.event', async (event) => {
      await Promise.resolve();
      completed.push((event.payload as { value: string }).value);
    });
    await bus.publishAsync(createDomainEvent('test.event', { value: 'async' }));
    expect(completed).toEqual(['async']);
    unsubscribe();
    expect(bus.listenerCount('test.event')).toBe(0);

    const sync = jest.fn();
    const unsubscribeSync = bus.subscribe('test.event', sync);
    bus.publish(createDomainEvent('test.event', { value: 'sync' }));
    expect(sync).toHaveBeenCalled();
    unsubscribeSync();
  });
});

describe('CronRegistrationService', () => {
  it('registers stable UTC daily, weekly and expired-token cleanup markers', async () => {
    const add = jest.fn(async () => ({ id: 'cron' }));
    const queues = { get: jest.fn(() => ({ add })) };
    const logger = loggerMock();
    const service = new CronRegistrationService(queues as unknown as QueueRegistryService, logger);
    await service.onModuleInit();
    expect(queues.get).toHaveBeenCalledWith('scheduler');
    expect(add).toHaveBeenNthCalledWith(
      1,
      'daily-summary',
      {},
      {
        jobId: 'daily-summary',
        repeat: { pattern: '0 8 * * *', tz: 'UTC' },
        removeOnComplete: true,
      },
    );
    expect(add).toHaveBeenNthCalledWith(
      2,
      'weekly-digest',
      {},
      {
        jobId: 'weekly-digest',
        repeat: { pattern: '0 8 * * 1', tz: 'UTC' },
        removeOnComplete: true,
      },
    );
    expect(add).toHaveBeenNthCalledWith(
      3,
      'expired-token-cleanup',
      {},
      {
        jobId: 'expired-token-cleanup',
        repeat: { pattern: '0 3 * * *', tz: 'UTC' },
        removeOnComplete: true,
      },
    );
    expect(logger.log).toHaveBeenCalledTimes(3);
  });

  it('logs registration failures without blocking startup', async () => {
    const logger = loggerMock();
    const queues = {
      get: jest.fn(() => ({
        add: jest.fn(async () => {
          throw new Error('redis down');
        }),
      })),
    };
    const service = new CronRegistrationService(queues as unknown as QueueRegistryService, logger);
    await expect(service.onModuleInit()).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledTimes(3);
  });

  it('logs non-Error registration failures', async () => {
    const logger = loggerMock();
    const queues = {
      get: jest.fn(() => ({
        add: jest.fn(async () => {
          throw 'redis down';
        }),
      })),
    };
    const service = new CronRegistrationService(queues as unknown as QueueRegistryService, logger);
    await expect(service.onModuleInit()).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('unknown error'),
      CronRegistrationService.name,
    );
  });
});
