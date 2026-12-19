import { createDefaultJobOptions } from '../src/common/constants/queue.constants';
import { ALL_QUEUE_NAMES, DEAD_LETTER_QUEUE, QUEUE_NAMES } from '../src/queues/queue.constants';
import { WorkerManagerService } from '../src/queues/worker-manager.service';
import type { AppConfigService } from '../src/config/app-config.service';

describe('BullMQ foundation', () => {
  it('defines all six future queues', () => {
    expect(ALL_QUEUE_NAMES).toEqual([
      QUEUE_NAMES.EMAIL,
      QUEUE_NAMES.NOTIFICATIONS,
      QUEUE_NAMES.REMINDERS,
      QUEUE_NAMES.REPORTS,
      QUEUE_NAMES.IMPORTS,
      QUEUE_NAMES.SCHEDULER,
    ]);
  });

  it('keeps the dead-letter queue outside the six business queues', () => {
    expect(DEAD_LETTER_QUEUE).toBe('dead-letter');
    expect(ALL_QUEUE_NAMES).not.toContain(DEAD_LETTER_QUEUE);
  });

  it('uses configured retry and exponential backoff defaults', () => {
    const options = createDefaultJobOptions({
      concurrency: 5,
      retryAttempts: 5,
      backoffDelayMs: 2000,
      healthIntervalMs: 30_000,
    });
    expect(options.attempts).toBe(5);
    expect(options.backoff).toEqual({ type: 'exponential', delay: 2000 });
  });

  it('starts with no business processors until a registrar registers one', () => {
    const manager = new WorkerManagerService(
      {} as never,
      { queue: { concurrency: 5 } } as AppConfigService,
      {} as never,
      {} as never,
      { record: jest.fn(async () => undefined) } as never,
      { publish: jest.fn(async () => undefined) } as never,
    );
    expect(manager.getRegisteredProcessors()).toEqual([]);
  });
});
