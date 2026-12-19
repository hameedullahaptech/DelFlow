import { AsyncLocalStorage } from 'node:async_hooks';

/** Shared storage so framework-level loggers can read the active request ID. */
export const correlationStorage = new AsyncLocalStorage<string>();
