import { randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse, type NextRequest } from 'next/server';
import { authSessionSchema, authUserSchema } from '@/schemas/auth.schema';
import type { AuthSessionData, AuthUser } from '@/types/auth.type';
import {
  accessCookieOptions,
  createCsrfToken,
  csrfCookieOptions,
  isCsrfTokenValid,
  isRefreshStale,
  refreshCookieOptions,
  type CookieWriteOptions,
  type SessionCookieValues,
} from '@/lib/session';
import { CSRF_HEADER, COOKIE_NAMES } from '@/lib/session.constants';
import {
  BackendRequestError,
  backendFailureMessage,
  backendRequest,
  normalizeRequestId,
  type BackendMethod,
  type BackendResponse,
} from './backend';

export type BffCookieWrite =
  | { kind: 'set'; name: string; value: string; options: CookieWriteOptions }
  | { kind: 'delete'; name: string };

interface InFlightRefresh {
  token: string;
  promise: Promise<AuthSessionData>;
}

// Single-flight across all route handlers in this Next.js process.
let inFlightRefresh: InFlightRefresh | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function unwrapEnvelope(value: unknown): unknown {
  if (isRecord(value) && 'data' in value) return value.data;
  return value;
}

export async function readSessionCookies(): Promise<SessionCookieValues> {
  const jar = await cookies();
  return {
    accessToken: jar.get(COOKIE_NAMES.access)?.value,
    refreshToken: jar.get(COOKIE_NAMES.refresh)?.value,
    csrfToken: jar.get(COOKIE_NAMES.csrf)?.value,
  };
}

export function applyCookieWrites(response: NextResponse, writes: BffCookieWrite[]): void {
  for (const write of writes) {
    if (write.kind === 'delete') {
      response.cookies.set(write.name, '', { path: '/', maxAge: 0 });
      continue;
    }
    response.cookies.set(write.name, write.value, write.options);
  }
}

export async function sessionCookieWrites(
  session: AuthSessionData,
  csrfToken?: string,
): Promise<BffCookieWrite[]> {
  const existing = csrfToken ?? (await readSessionCookies()).csrfToken ?? createCsrfToken();
  return [
    {
      kind: 'set',
      name: COOKIE_NAMES.access,
      value: session.tokens.accessToken,
      options: accessCookieOptions(),
    },
    {
      kind: 'set',
      name: COOKIE_NAMES.refresh,
      value: session.tokens.refreshToken,
      options: refreshCookieOptions(),
    },
    {
      kind: 'set',
      name: COOKIE_NAMES.csrf,
      value: existing,
      options: csrfCookieOptions(),
    },
  ];
}

export function clearSessionWrites(): BffCookieWrite[] {
  return [
    { kind: 'delete', name: COOKIE_NAMES.access },
    { kind: 'delete', name: COOKIE_NAMES.refresh },
    { kind: 'delete', name: COOKIE_NAMES.csrf },
  ];
}

async function callBackendRefresh(
  refreshToken: string,
  requestId?: string,
): Promise<AuthSessionData> {
  const response = await backendRequest('/auth/refresh', {
    method: 'POST',
    body: { refreshToken },
    requestId,
  });
  if (response.status < 200 || response.status >= 300) {
    throw new BackendRequestError(backendFailureMessage(response), response.status);
  }
  const parsed = authSessionSchema.safeParse(unwrapEnvelope(response.data));
  if (!parsed.success) {
    throw new BackendRequestError('The API returned an invalid session.', 502);
  }
  return parsed.data;
}

export async function refreshSession(
  refreshToken: string,
  requestId?: string,
): Promise<AuthSessionData> {
  if (inFlightRefresh?.token === refreshToken) return inFlightRefresh.promise;

  const promise = callBackendRefresh(refreshToken, requestId);
  const entry: InFlightRefresh = { token: refreshToken, promise };
  inFlightRefresh = entry;
  void promise.then(
    () => {
      if (inFlightRefresh === entry) inFlightRefresh = null;
    },
    () => {
      if (inFlightRefresh === entry) inFlightRefresh = null;
    },
  );
  return promise;
}

export async function refreshAndApply(
  writes: BffCookieWrite[],
  refreshTokenUsed?: string,
  requestId?: string,
): Promise<AuthSessionData> {
  const before = refreshTokenUsed ?? (await readSessionCookies()).refreshToken;
  if (!before) {
    throw new BackendRequestError('Your session has expired. Please sign in again.', 401);
  }

  const session = await refreshSession(before, requestId);
  const after = (await readSessionCookies()).refreshToken;
  if (isRefreshStale(before, after, session.tokens.refreshToken)) {
    writes.push(...clearSessionWrites());
    throw new BackendRequestError(
      'This session was renewed in another tab. Please sign in again.',
      401,
    );
  }
  // Preserve the readable CSRF cookie; a refresh token must never be exposed to JS.
  writes.push(...(await sessionCookieWrites(session)));
  return session;
}

export function bffErrorResponse(
  status: number,
  message: string,
  path = '/api',
  error?: string,
  requestId: string = randomUUID(),
): NextResponse {
  return NextResponse.json(
    {
      statusCode: status,
      message,
      error: error ?? (status === 403 ? 'Forbidden' : 'Request failed'),
      path,
      requestId,
      timestamp: new Date().toISOString(),
    },
    { status, headers: { 'x-request-id': requestId } },
  );
}

function makeBackendResponse(response: BackendResponse, writes: BffCookieWrite[]): NextResponse {
  const headers: Record<string, string> = { 'content-type': response.contentType };
  const disposition = response.headers.get('content-disposition');
  if (disposition) headers['content-disposition'] = disposition;
  const cacheControl = response.headers.get('cache-control');
  if (cacheControl) headers['cache-control'] = cacheControl;
  const requestId = response.headers.get('x-request-id');
  if (requestId) headers['x-request-id'] = requestId;

  const isJson = response.contentType.toLowerCase().includes('json');
  const payload: BodyInit | null =
    response.status === 204
      ? null
      : response.bytes.byteLength === 0
        ? null
        : isJson
          ? response.bodyText
          : (response.bytes as unknown as BodyInit);

  const next = new NextResponse(payload, { status: response.status, headers });
  applyCookieWrites(next, writes);
  return next;
}

interface ProxyOptions {
  method?: BackendMethod;
  requireCsrf?: boolean;
  withAuth?: boolean;
}

export async function proxyBff(
  request: NextRequest,
  backendPath: string,
  options: ProxyOptions = {},
): Promise<NextResponse> {
  const { method = 'GET', requireCsrf = false, withAuth = true } = options;
  const requestId = normalizeRequestId(request.headers.get('x-request-id'));
  const writes: BffCookieWrite[] = [];
  const values = await readSessionCookies();

  if (requireCsrf && !isCsrfTokenValid(values.csrfToken, request.headers.get(CSRF_HEADER))) {
    return bffErrorResponse(
      403,
      'CSRF token is missing or invalid.',
      request.nextUrl.pathname,
      undefined,
      requestId,
    );
  }

  let body: unknown;
  if (method === 'POST' || method === 'PATCH' || method === 'DELETE') {
    const text = await request.text();
    if (text) {
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        return bffErrorResponse(
          400,
          'A valid JSON body is required.',
          request.nextUrl.pathname,
          undefined,
          requestId,
        );
      }
    } else if (method !== 'DELETE') {
      return bffErrorResponse(
        400,
        'A valid JSON body is required.',
        request.nextUrl.pathname,
        undefined,
        requestId,
      );
    }
  }

  let accessToken = values.accessToken;
  let refreshed = false;
  if (withAuth && !accessToken && values.refreshToken) {
    try {
      accessToken = (await refreshAndApply(writes, values.refreshToken, requestId)).tokens
        .accessToken;
      refreshed = true;
    } catch (error) {
      writes.push(...clearSessionWrites());
      const response = bffErrorResponse(
        401,
        error instanceof Error ? error.message : 'Your session has expired.',
        request.nextUrl.pathname,
        undefined,
        requestId,
      );
      applyCookieWrites(response, writes);
      return response;
    }
  }

  const path = `${backendPath}${request.nextUrl.search}`;
  let result: BackendResponse;
  try {
    result = await backendRequest(path, { method, body, accessToken, requestId });
  } catch (error) {
    const response = bffErrorResponse(
      503,
      error instanceof Error ? error.message : 'The API is unreachable.',
      request.nextUrl.pathname,
    );
    applyCookieWrites(response, writes);
    return response;
  }

  if (result.status === 401 && withAuth && values.refreshToken && !refreshed) {
    try {
      accessToken = (await refreshAndApply(writes, values.refreshToken, requestId)).tokens
        .accessToken;
      result = await backendRequest(path, { method, body, accessToken, requestId });
    } catch {
      writes.push(...clearSessionWrites());
      const response = bffErrorResponse(
        401,
        'Your session has expired. Please sign in again.',
        request.nextUrl.pathname,
        undefined,
        requestId,
      );
      applyCookieWrites(response, writes);
      return response;
    }
  }

  if (result.status === 401 && withAuth) {
    writes.push(...clearSessionWrites());
  }

  return makeBackendResponse(result, writes);
}

/** Forwards multipart bodies verbatim so file bytes never pass through JSON parsing. */
export async function proxyBffMultipart(
  request: NextRequest,
  backendPath: string,
): Promise<NextResponse> {
  const requestId = normalizeRequestId(request.headers.get('x-request-id'));
  const writes: BffCookieWrite[] = [];
  if (!isCsrfTokenValid((await readSessionCookies()).csrfToken, request.headers.get(CSRF_HEADER))) {
    return bffErrorResponse(
      403,
      'CSRF token is missing or invalid.',
      request.nextUrl.pathname,
      undefined,
      requestId,
    );
  }

  const values = await readSessionCookies();
  let accessToken = values.accessToken;
  let refreshed = false;
  if (!accessToken && values.refreshToken) {
    try {
      accessToken = (await refreshAndApply(writes, values.refreshToken, requestId)).tokens
        .accessToken;
      refreshed = true;
    } catch (error) {
      writes.push(...clearSessionWrites());
      const response = bffErrorResponse(
        401,
        error instanceof Error ? error.message : 'Your session has expired.',
        request.nextUrl.pathname,
        undefined,
        requestId,
      );
      applyCookieWrites(response, writes);
      return response;
    }
  }

  const path = `${backendPath}${request.nextUrl.search}`;
  const rawBody = await request.arrayBuffer();
  const contentType = request.headers.get('content-type') ?? 'multipart/form-data';
  let result: BackendResponse;
  try {
    result = await backendRequest(path, {
      method: 'POST',
      rawBody,
      contentType,
      accessToken,
      requestId,
    });
  } catch (error) {
    const response = bffErrorResponse(
      503,
      error instanceof Error ? error.message : 'The API is unreachable.',
      request.nextUrl.pathname,
    );
    applyCookieWrites(response, writes);
    return response;
  }

  if (result.status === 401 && values.refreshToken && !refreshed) {
    try {
      accessToken = (await refreshAndApply(writes, values.refreshToken, requestId)).tokens
        .accessToken;
      result = await backendRequest(path, {
        method: 'POST',
        rawBody,
        contentType,
        accessToken,
        requestId,
      });
    } catch {
      writes.push(...clearSessionWrites());
      const response = bffErrorResponse(
        401,
        'Your session has expired. Please sign in again.',
        request.nextUrl.pathname,
        undefined,
        requestId,
      );
      applyCookieWrites(response, writes);
      return response;
    }
  }

  if (result.status === 401) writes.push(...clearSessionWrites());
  return makeBackendResponse(result, writes);
}

/** Used by server component layouts. Never performs a refresh (cookies cannot be set there). */
export async function getServerSessionUser(): Promise<AuthUser | null> {
  const values = await readSessionCookies();
  if (!values.accessToken) return null;

  try {
    const response = await backendRequest('/auth/me', { accessToken: values.accessToken });
    if (response.status !== 200) return null;
    const parsed = authUserSchema.safeParse(unwrapEnvelope(response.data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
