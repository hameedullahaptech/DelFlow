export const QUEUE_NAMES = {
  EMAIL: 'email',
  NOTIFICATIONS: 'notifications',
  REMINDERS: 'reminders',
  REPORTS: 'reports',
  IMPORTS: 'imports',
  SCHEDULER: 'scheduler',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

/** Terminal-failure archive. Deliberately excluded from the six business queues. */
export const DEAD_LETTER_QUEUE = 'dead-letter' as const;

export const ALL_QUEUE_NAMES: readonly QueueName[] = Object.values(QUEUE_NAMES);
