import { NextResponse, type NextRequest } from 'next/server';
import { isCsrfTokenValid } from '@/lib/session';
import { CSRF_HEADER } from '@/lib/session.constants';
import { normalizeRequestId } from '@/lib/server/backend';
import {
  applyCookieWrites,
  bffErrorResponse,
  clearSessionWrites,
  readSessionCookies,
  refreshAndApply,
  type BffCookieWrite,
} from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const requestId = normalizeRequestId(request.headers.get('x-request-id'));
  const values = await readSessionCookies();
  if (!isCsrfTokenValid(values.csrfToken, request.headers.get(CSRF_HEADER))) {
    return bffErrorResponse(
      403,
      'CSRF token is missing or invalid.',
      '/api/auth/refresh',
      undefined,
      requestId,
    );
  }
  if (!values.refreshToken) {
    return bffErrorResponse(
      401,
      'Your session has expired. Please sign in again.',
      '/api/auth/refresh',
      undefined,
      requestId,
    );
  }

  const writes: BffCookieWrite[] = [];
  try {
    const session = await refreshAndApply(writes, values.refreshToken, requestId);
    const response = NextResponse.json(
      {
        statusCode: 200,
        data: { user: session.user },
        requestId: requestId ?? 'bff',
        timestamp: new Date().toISOString(),
      },
      { headers: { 'x-request-id': requestId ?? 'bff' } },
    );
    applyCookieWrites(response, writes);
    return response;
  } catch (error) {
    writes.push(...clearSessionWrites());
    const response = bffErrorResponse(
      401,
      error instanceof Error ? error.message : 'Your session has expired.',
      '/api/auth/refresh',
      undefined,
      requestId,
    );
    applyCookieWrites(response, writes);
    return response;
  }
}
