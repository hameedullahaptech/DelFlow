import {
  ACCESS_TOKEN_MAX_AGE,
  COOKIE_NAMES,
  CSRF_TOKEN_MAX_AGE,
  REFRESH_TOKEN_MAX_AGE,
} from './session.constants';

export interface SessionCookieValues {
  accessToken?: string;
  refreshToken?: string;
  csrfToken?: string;
}

export interface CookieWriteOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax';
  path: '/';
  maxAge: number;
}

export function getCookieOptions(maxAge: number, httpOnly: boolean): CookieWriteOptions {
  return {
    httpOnly,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge,
  };
}

export const accessCookieOptions = () => getCookieOptions(ACCESS_TOKEN_MAX_AGE, true);
export const refreshCookieOptions = () => getCookieOptions(REFRESH_TOKEN_MAX_AGE, true);
export const csrfCookieOptions = () => getCookieOptions(CSRF_TOKEN_MAX_AGE, false);

export function createCsrfToken(): string {
  if (typeof crypto === 'undefined' || typeof crypto.randomUUID !== 'function') {
    throw new Error('A cryptographically secure CSRF token generator is unavailable.');
  }
  return crypto.randomUUID();
}

function constantTimeEquals(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export function isCsrfTokenValid(
  cookieValue: string | undefined,
  headerValue: string | null,
): boolean {
  if (!cookieValue || !headerValue) return false;
  return constantTimeEquals(cookieValue, headerValue);
}

/**
 * A refresh is stale when another tab/browser context rotated the cookie to a
 * token that this refresh call did not produce. The caller must clear the
 * session and require a fresh login in that case.
 */
export function isRefreshStale(
  tokenUsed: string | undefined,
  cookieAfterRefresh: string | undefined,
  tokenIssued: string,
): boolean {
  if (!tokenUsed) return true;
  if (!cookieAfterRefresh) return false;
  return cookieAfterRefresh !== tokenUsed && cookieAfterRefresh !== tokenIssued;
}

export function hasSessionCookie(values: SessionCookieValues): boolean {
  return Boolean(values.accessToken || values.refreshToken);
}

export const sessionCookieNames = COOKIE_NAMES;
