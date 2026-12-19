const SENSITIVE_KEY =
  /(password|passwordhash|tokensecret|tokenhash|resettoken|secret|authorization|cookie|apikey|privatekey|credential)/i;
const TOKEN_KEY = /^(accessToken|refreshToken)$/i;

const MAX_DEPTH = 8;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype = Object.getPrototypeOf(value) as object | null;
  return prototype === Object.prototype || prototype === null;
}

/**
 * Defense-in-depth response sanitizer. It does not replace explicit DTOs or the
 * class-transformer decision tracked by APV-02; it only prevents obvious secret
 * keys from leaking through an unintended response shape.
 */
export function sanitizeOutput(value: unknown, allowTokens = false, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object' || depth >= MAX_DEPTH) return value;
  if (value instanceof Date || value instanceof Uint8Array) return value;
  if (!isPlainObject(value) && !Array.isArray(value)) return value;

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeOutput(item, allowTokens, depth + 1));
  }

  const result: Record<string, unknown> = {};
  for (const [key, nested] of Object.entries(value)) {
    if (SENSITIVE_KEY.test(key)) continue;
    if (TOKEN_KEY.test(key) && !allowTokens) continue;
    result[key] = sanitizeOutput(nested, allowTokens, depth + 1);
  }
  return result;
}
