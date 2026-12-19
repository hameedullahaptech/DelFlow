import { NextResponse } from 'next/server';
import { createCsrfToken, csrfCookieOptions } from '@/lib/session';
import { COOKIE_NAMES } from '@/lib/session.constants';
import { readSessionCookies } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export async function GET() {
  const values = await readSessionCookies();
  const token = values.csrfToken ?? createCsrfToken();
  const response = NextResponse.json({ csrfToken: token });
  response.cookies.set(COOKIE_NAMES.csrf, token, csrfCookieOptions());
  return response;
}
