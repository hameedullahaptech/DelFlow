import { NextResponse, type NextRequest } from 'next/server';
import { loginSchema } from '@/schemas/auth.schema';
import { authSessionSchema } from '@/schemas/auth.schema';
import { createCsrfToken, isCsrfTokenValid } from '@/lib/session';
import { CSRF_HEADER } from '@/lib/session.constants';
import { backendFailureMessage, backendRequest, normalizeRequestId } from '@/lib/server/backend';
import {
  applyCookieWrites,
  bffErrorResponse,
  readSessionCookies,
  sessionCookieWrites,
  unwrapEnvelope,
} from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const requestId = normalizeRequestId(request.headers.get('x-request-id'));
  const values = await readSessionCookies();
  if (!isCsrfTokenValid(values.csrfToken, request.headers.get(CSRF_HEADER))) {
    return bffErrorResponse(403, 'CSRF token is missing or invalid.', '/api/auth/login');
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return bffErrorResponse(400, 'A valid JSON body is required.', '/api/auth/login');
  }
  const parsedInput = loginSchema.safeParse(input);
  if (!parsedInput.success) {
    return bffErrorResponse(400, 'Enter a valid email and password.', '/api/auth/login');
  }

  let result;
  try {
    result = await backendRequest('/auth/login', {
      method: 'POST',
      body: parsedInput.data,
      requestId,
    });
  } catch (error) {
    return bffErrorResponse(
      503,
      error instanceof Error ? error.message : 'The API is unreachable.',
      '/api/auth/login',
    );
  }
  if (result.status < 200 || result.status >= 300) {
    return bffErrorResponse(
      result.status,
      backendFailureMessage(result),
      '/api/auth/login',
      undefined,
      requestId,
    );
  }

  const session = authSessionSchema.safeParse(unwrapEnvelope(result.data));
  if (!session.success) {
    return bffErrorResponse(
      502,
      'The API returned an invalid session.',
      '/api/auth/login',
      undefined,
      requestId,
    );
  }

  const responseRequestId = result.headers.get('x-request-id') ?? requestId ?? 'bff';
  // Deliberately return only the user: tokens stay inside HttpOnly cookies.
  const response = NextResponse.json(
    {
      statusCode: result.status,
      data: { user: session.data.user },
      requestId: responseRequestId,
      timestamp: new Date().toISOString(),
    },
    { headers: { 'x-request-id': responseRequestId } },
  );
  applyCookieWrites(response, await sessionCookieWrites(session.data, createCsrfToken()));
  return response;
}
