jest.mock('next/server', () => ({
  __esModule: true,
  NextResponse: {
    json: (body: unknown, init?: { status?: number; headers?: Record<string, string> }) => ({
      status: init?.status ?? 200,
      headers: new Headers(init?.headers ?? {}),
      json: async () => body,
    }),
  },
}));

jest.mock('next/headers', () => ({
  cookies: jest.fn(async () => ({ get: jest.fn(() => undefined) })),
}));

import { backendRequest, normalizeRequestId } from '@/lib/server/backend';
import { bffErrorResponse } from '@/lib/server/session';

const fetchMock = jest.fn();
const originalFetch = global.fetch;

function jsonResponse(status: number, body: unknown, requestId = 'backend-generated'): Response {
  const bytes = new TextEncoder().encode(JSON.stringify(body));
  return {
    status,
    headers: new Headers({
      'content-type': 'application/json',
      'x-request-id': requestId,
    }),
    arrayBuffer: async () => bytes.buffer as ArrayBuffer,
  } as unknown as Response;
}

function outboundHeaders(): Record<string, string> {
  return fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
}

describe('Phase 5 request-ID continuity', () => {
  beforeAll(() => {
    Object.assign(globalThis, {
      TextEncoder: class {
        encode(value: string): Uint8Array {
          return new Uint8Array(Buffer.from(value, 'utf8'));
        }
      },
      TextDecoder: class {
        decode(value: Uint8Array): string {
          return Buffer.from(value).toString('utf8');
        }
      },
    });
    if (!AbortSignal.timeout) {
      Object.assign(AbortSignal, { timeout: () => new AbortController().signal });
    }
  });

  beforeEach(() => {
    global.fetch = fetchMock as unknown as typeof fetch;
    fetchMock.mockReset();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('accepts only the validated browser request-ID shape', () => {
    expect(normalizeRequestId('browser-id-123')).toBe('browser-id-123');
    expect(normalizeRequestId('bad id!')).toBeUndefined();
    expect(normalizeRequestId('a'.repeat(129))).toBeUndefined();
    expect(normalizeRequestId(null)).toBeUndefined();
  });

  it('forwards a valid browser request ID to the backend', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ok: true }));

    await backendRequest('/auth/login', {
      method: 'POST',
      body: { email: 'user@example.com' },
      requestId: 'browser-id-123',
    });

    expect(outboundHeaders()['x-request-id']).toBe('browser-id-123');
  });

  it('replaces a malformed incoming ID before calling the backend', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { ok: true }));

    await backendRequest('/health', { requestId: 'bad id!' });

    const forwarded = outboundHeaders()['x-request-id'];
    expect(forwarded).not.toBe('bad id!');
    expect(forwarded).toMatch(/^[a-zA-Z0-9._-]{1,128}$/);
  });

  it('returns the same request ID in BFF-originated error bodies and headers', async () => {
    const response = bffErrorResponse(
      503,
      'The API is unreachable.',
      '/api/health',
      undefined,
      'browser-id-123',
    );

    expect(response.headers.get('x-request-id')).toBe('browser-id-123');
    await expect(response.json()).resolves.toMatchObject({ requestId: 'browser-id-123' });
  });
});
