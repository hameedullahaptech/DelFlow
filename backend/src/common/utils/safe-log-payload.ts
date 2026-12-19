const REDACTED = '[REDACTED]';

const SENSITIVE_KEY =
  /(password|passwd|pwd|secret|token|authorization|cookie|api[_-]?key|access[_-]?key|private[_-]?key|credential|reseturl|signature|filekey)/i;

const SENSITIVE_ASSIGNMENT =
  /\b((?:[a-z0-9]+[_-])*(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|authorization|cookie))\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;&}]+)/gi;

const SENSITIVE_QUERY =
  /([?&](?:token|access_token|refresh_token|password|api[_-]?key|key)=)[^&\s]+/gi;

const BEARER = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;

const MAX_DEPTH = 6;
const MAX_KEYS = 50;
const MAX_ARRAY_ITEMS = 25;
const MAX_STRING_LENGTH = 2000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function redactLogString(value: string): string {
  return value
    .replace(BEARER, `Bearer ${REDACTED}`)
    .replace(JWT, REDACTED)
    .replace(SENSITIVE_ASSIGNMENT, (_match, key: string) => `${key}=${REDACTED}`)
    .replace(SENSITIVE_QUERY, (_match, prefix: string) => `${prefix}${REDACTED}`)
    .slice(0, MAX_STRING_LENGTH);
}

/**
 * Produces a JSON-safe copy suitable for structured logging. The input is never
 * mutated. Stacks are dropped, sensitive keys are replaced wholesale, and
 * sensitive values embedded in strings are redacted by pattern.
 */
export function redactForLogging(
  value: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet(),
): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactLogString(value.message),
    };
  }

  if (typeof value === 'string') return redactLogString(value);
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'undefined') return null;
  if (typeof value === 'function' || typeof value === 'symbol') return REDACTED;

  if (depth >= MAX_DEPTH) return '[truncated]';
  if (seen.has(value)) return '[circular]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.slice(0, MAX_ARRAY_ITEMS).map((item) => redactForLogging(item, depth + 1, seen));
  }

  if (isRecord(value)) {
    const result: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value).slice(0, MAX_KEYS)) {
      // Stack traces are dropped entirely, not merely redacted, so no path remains.
      if (key.toLowerCase() === 'stack') continue;
      if (SENSITIVE_KEY.test(key)) {
        result[key] = REDACTED;
        continue;
      }
      result[key] = redactForLogging(nested, depth + 1, seen);
    }
    return result;
  }

  return REDACTED;
}
