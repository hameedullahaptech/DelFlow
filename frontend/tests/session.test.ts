import { getBackendBaseUrl } from '@/lib/server/backend';
import { catchAllBackendPath } from '@/lib/server/route-path';
import { bffErrorResponse } from '@/lib/server/session';
import {
  accessCookieOptions,
  csrfCookieOptions,
  isCsrfTokenValid,
  isRefreshStale,
  refreshCookieOptions,
} from '@/lib/session';
import { apiClient } from '@/services/api-client';

jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number; headers?: Record<string, string> }) => ({
      status: init?.status ?? 200,
      headers: {
        get: (key: string) => init?.headers?.[key.toLowerCase()] ?? null,
      },
      json: async () => body,
    }),
  },
}));

describe('session and CSRF helpers', () => {
  it('validates the double-submit CSRF token', () => {
    expect(isCsrfTokenValid('token-123', 'token-123')).toBe(true);
    expect(isCsrfTokenValid('token-123', 'token-456')).toBe(false);
    expect(isCsrfTokenValid(undefined, 'token-123')).toBe(false);
    expect(isCsrfTokenValid('token-123', null)).toBe(false);
  });

  it('detects a refresh token rotated by another tab', () => {
    expect(isRefreshStale('old', 'old', 'new')).toBe(false);
    expect(isRefreshStale('old', 'new', 'new')).toBe(false);
    expect(isRefreshStale('old', 'third-party-token', 'new')).toBe(true);
    expect(isRefreshStale('old', undefined, 'new')).toBe(false);
    expect(isRefreshStale(undefined, 'new', 'new')).toBe(true);
  });

  it('usesHttpOnly cookies for tokens and a readable CSRF cookie', () => {
    expect(accessCookieOptions()).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 900,
    });
    expect(refreshCookieOptions()).toMatchObject({ httpOnly: true, maxAge: 604_800 });
    expect(csrfCookieOptions()).toMatchObject({ httpOnly: false, path: '/', maxAge: 604_800 });
  });

  it('builds safe backend paths from catch-all segments', () => {
    expect(catchAllBackendPath('/users', undefined)).toBe('/users');
    expect(catchAllBackendPath('/users', ['me'])).toBe('/users/me');
    expect(catchAllBackendPath('/roles', ['id', 'assign', 'user-id'])).toBe(
      '/roles/id/assign/user-id',
    );
    expect(catchAllBackendPath('/users', ['../admin'])).toBeNull();
  });

  it('prefers the server-only internal API URL and keeps the browser on the BFF', () => {
    const original = process.env.API_INTERNAL_URL;
    process.env.API_INTERNAL_URL = 'http://internal:4000/api/v1/';
    try {
      expect(getBackendBaseUrl()).toBe('http://internal:4000/api/v1');
    } finally {
      if (original === undefined) delete process.env.API_INTERNAL_URL;
      else process.env.API_INTERNAL_URL = original;
    }
    expect(apiClient.defaults.baseURL).toBe('/api');
  });

  it('returns a real request ID in BFF error bodies and headers', async () => {
    const response = bffErrorResponse(500, 'Backend unavailable', '/api/projects');
    const requestId = response.headers.get('x-request-id');

    expect(response.status).toBe(500);
    expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
    await expect(response.json()).resolves.toMatchObject({
      statusCode: 500,
      path: '/api/projects',
      requestId,
    });
  });
});
