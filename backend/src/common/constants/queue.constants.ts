import type { JobsOptions } from 'bullmq';
import type { QueueSettings } from '../../config/configuration';

export function createDefaultJobOptions(settings: QueueSettings): JobsOptions {
  return {
    attempts: settings.retryAttempts,
    backoff: {
      type: 'exponential',
      delay: settings.backoffDelayMs,
    },
    removeOnComplete: { age: 86_400, count: 1000 },
    removeOnFail: { age: 604_800 },
  };
}
