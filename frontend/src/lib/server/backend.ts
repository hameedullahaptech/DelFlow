export type BackendMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface BackendResponse {
  status: number;
  contentType: string;
  bodyText: string;
  bytes: Uint8Array;
  headers: Headers;
  data: unknown;
}

interface BackendRequestOptions {
  method?: BackendMethod;
  body?: unknown;
  rawBody?: BodyInit;
  contentType?: string;
  accessToken?: string;
  requestId?: string;
}

export class BackendRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'BackendRequestError';
    this.status = status;
  }
}

export function getBackendBaseUrl(): string {
  const configured =
    process.env.API_INTERNAL_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    'http://localhost:4000/api/v1';
  return configured.replace(/\/+$/, '');
}

export function backendUrl(path: string): string {
  return `${getBackendBaseUrl()}/${path.replace(/^\/+/, '')}`;
}

function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `bff-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/** Mirrors the backend request-ID header contract; unsafe values are replaced. */
export function normalizeRequestId(value: string | null | undefined): string | undefined {
  return value && /^[a-zA-Z0-9._-]{1,128}$/.test(value) ? value : undefined;
}

function parseBody(bodyText: string): unknown {
  if (!bodyText) return null;
  try {
    return JSON.parse(bodyText) as unknown;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorMessageFrom(bodyText: string, status: number): string {
  const parsed = parseBody(bodyText);
  if (isRecord(parsed) && 'message' in parsed) {
    const message = parsed.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) {
      const parts = message.filter((part): part is string => typeof part === 'string');
      if (parts.length > 0) return parts.join(', ');
    }
  }
  return status === 401 ? 'Your session has expired. Please sign in again.' : 'The request failed.';
}

/**
 * Server-to-server call. Tokens are only ever placed in an outbound header and
 * are never written to logs or returned verbatim to the browser.
 */
export async function backendRequest(
  path: string,
  options: BackendRequestOptions = {},
): Promise<BackendResponse> {
  const { method = 'GET', body, rawBody, contentType, accessToken, requestId } = options;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'x-request-id': normalizeRequestId(requestId) ?? createRequestId(),
  };
  if (body !== undefined && rawBody === undefined) headers['Content-Type'] = 'application/json';
  if (rawBody !== undefined && contentType) headers['Content-Type'] = contentType;
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let response: Response;
  try {
    response = await fetch(backendUrl(path), {
      method,
      headers,
      body: rawBody !== undefined ? rawBody : body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new BackendRequestError('The API is unreachable. Please try again.', 503);
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  const bodyText = new TextDecoder().decode(bytes);
  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? 'application/json',
    bodyText,
    bytes,
    headers: response.headers,
    data: parseBody(bodyText),
  };
}

export function backendFailureMessage(response: BackendResponse): string {
  return errorMessageFrom(response.bodyText, response.status);
}
