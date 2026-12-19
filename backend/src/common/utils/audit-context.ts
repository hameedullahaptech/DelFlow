import { AsyncLocalStorage } from 'node:async_hooks';

/** Request-scoped client IP used only by durable audit records. */
export const auditIpStorage = new AsyncLocalStorage<string | undefined>();

export function readAuditIp(): string | undefined {
  return auditIpStorage.getStore();
}
