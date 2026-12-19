const SENSITIVE_KEY =
  /(password|secret|token|authorization|filekey|signature|cookie|reseturl|email|to)/i;
const REPLAY_SECRET_KEY =
  /(password|secret|token|authorization|signature|cookie|filekey|reseturl)/i;

/** Redacted job data suitable for durable metadata and admin inspection. */
export function redactJobPayload(value: unknown, depth = 0): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { value: String(value ?? null).slice(0, 200) };
  }
  if (depth > 4) return { value: '[truncated]' };

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !SENSITIVE_KEY.test(key))
      .slice(0, 30)
      .map(([key, nested]) => {
        if (typeof nested === 'string') return [key, nested.slice(0, 500)];
        if (typeof nested === 'number' || typeof nested === 'boolean' || nested === null) {
          return [key, nested];
        }
        if (Array.isArray(nested)) {
          return [key, nested.slice(0, 10).map((item) => String(item).slice(0, 200))];
        }
        return [key, redactJobPayload(nested, depth + 1)];
      }),
  );
}

/**
 * Internal replay data. Recipient identifiers are retained so an authorized
 * retry can reconstruct the job, while credentials and storage keys are not.
 * This value is never serialized by the failed-job admin endpoint.
 */
export function replayJobPayload(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !REPLAY_SECRET_KEY.test(key))
      .slice(0, 40)
      .map(([key, nested]) => {
        if (typeof nested === 'string') return [key, nested.slice(0, 4096)];
        if (typeof nested === 'number' || typeof nested === 'boolean' || nested === null) {
          return [key, nested];
        }
        if (Array.isArray(nested)) {
          return [key, nested.slice(0, 50).map((item) => String(item).slice(0, 1000))];
        }
        if (typeof nested === 'object') return [key, replayJobPayload(nested)];
        return [key, String(nested).slice(0, 1000)];
      }),
  );
}

export function jobRecordKey(queueName: string, jobId: string): string {
  return `${queueName}:${jobId}`;
}
