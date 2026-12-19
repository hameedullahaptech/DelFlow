jest.mock('next/server', () => {
  class MockNextResponse {
    readonly status: number;
    readonly headers: Headers;
    private readonly payload: string;

    constructor(
      body: BodyInit | null,
      init?: { status?: number; headers?: Record<string, string> },
    ) {
      this.status = init?.status ?? 200;
      this.headers = new Headers(init?.headers ?? {});
      this.payload = typeof body === 'string' ? body : '';
    }

    static json(body: unknown, init?: { status?: number; headers?: Record<string, string> }) {
      return new MockNextResponse(JSON.stringify(body), init);
    }

    async json(): Promise<unknown> {
      return JSON.parse(this.payload) as unknown;
    }
  }

  return { __esModule: true, NextResponse: MockNextResponse };
});

jest.mock('next/headers', () => ({
  cookies: jest.fn(async () => ({ get: jest.fn(() => undefined) })),
}));

jest.mock('@/lib/server/backend', () => ({
  BackendRequestError: class BackendRequestError extends Error {},
  backendFailureMessage: () => 'The API is unreachable.',
  backendRequest: jest.fn(),
  normalizeRequestId: (value: string | null | undefined) =>
    value && /^[a-zA-Z0-9._-]{1,128}$/.test(value) ? value : undefined,
}));

import type { NextRequest } from 'next/server';
import { backendRequest, type BackendResponse } from '@/lib/server/backend';
import { healthResponseSchema } from '@/schemas/health.schema';
import { proxyBff } from '@/lib/server/session';

const mockedBackendRequest = jest.mocked(backendRequest);

function fakeRequest(): NextRequest {
  return {
    headers: new Headers({ 'x-request-id': 'browser-id-123' }),
    nextUrl: new URL('http://localhost/api/health'),
    text: async () => '',
  } as unknown as NextRequest;
}

function backend503(): BackendResponse {
  const bodyText = JSON.stringify({
    statusCode: 503,
    message: 'Queue unavailable',
    error: 'Service Unavailable',
    path: '/api/v1/health',
    requestId: 'browser-id-123',
    timestamp: new Date(0).toISOString(),
  });
  return {
    status: 503,
    contentType: 'application/json',
    bodyText,
    bytes: new Uint8Array(Buffer.from(bodyText, 'utf8')),
    headers: new Headers({
      'content-type': 'application/json',
      'x-request-id': 'browser-id-123',
    }),
    data: JSON.parse(bodyText) as unknown,
  };
}

describe('Phase 5 BFF health proxy', () => {
  it('forwards the browser request ID and preserves a 503 readiness response', async () => {
    mockedBackendRequest.mockResolvedValueOnce(backend503());

    const response = await proxyBff(fakeRequest(), '/health', { withAuth: false });

    expect(mockedBackendRequest).toHaveBeenCalledWith(
      '/health',
      expect.objectContaining({ requestId: 'browser-id-123' }),
    );
    expect(response.status).toBe(503);
    expect(response.headers.get('x-request-id')).toBe('browser-id-123');
    await expect(response.json()).resolves.toMatchObject({
      statusCode: 503,
      requestId: 'browser-id-123',
    });
  });

  it('requires a queue check in the health envelope', () => {
    const check = { status: 'up', responseTimeMs: 1 };
    const base = {
      statusCode: 200,
      requestId: 'test-request-id',
      timestamp: new Date(0).toISOString(),
      data: {
        status: 'ok',
        appName: 'DelFlow',
        environment: 'test',
        version: '0.1.0',
        uptimeSeconds: 1,
        timestamp: new Date(0).toISOString(),
        checks: { database: check, redis: check },
      },
    };

    expect(healthResponseSchema.safeParse(base).success).toBe(false);
    expect(
      healthResponseSchema.safeParse({
        ...base,
        data: { ...base.data, checks: { ...base.data.checks, queue: check } },
      }).success,
    ).toBe(true);
  });
});
