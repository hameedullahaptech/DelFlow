import { NextResponse, type NextRequest } from 'next/server';
import { isCsrfTokenValid } from '@/lib/session';
import { CSRF_HEADER } from '@/lib/session.constants';
import { backendRequest, normalizeRequestId } from '@/lib/server/backend';
import {
  applyCookieWrites,
  bffErrorResponse,
  clearSessionWrites,
  readSessionCookies,
} from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const requestId = normalizeRequestId(request.headers.get('x-request-id'));
  const values = await readSessionCookies();
  if (!isCsrfTokenValid(values.csrfToken, request.headers.get(CSRF_HEADER))) {
    return bffErrorResponse(
      403,
      'CSRF token is missing or invalid.',
      '/api/auth/logout',
      undefined,
      requestId,
    );
  }

  try {
    await backendRequest('/auth/logout', {
      method: 'POST',
      body: { refreshToken: values.refreshToken ?? '' },
      accessToken: values.accessToken,
      requestId,
    });
  } catch {
    // Local session teardown must succeed even when the API is unavailable.
  }

  const response = NextResponse.json(
    {
      statusCode: 200,
      data: { message: 'Signed out.' },
      requestId: requestId ?? 'bff',
      timestamp: new Date().toISOString(),
    },
    { headers: { 'x-request-id': requestId ?? 'bff' } },
  );
  applyCookieWrites(response, clearSessionWrites());
  return response;
}
