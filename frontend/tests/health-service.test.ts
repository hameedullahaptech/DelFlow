import { apiClient } from '@/services/api-client';
import { getHealth } from '@/services/health.service';

jest.mock('@/services/api-client', () => ({
  apiClient: { get: jest.fn() },
}));

const mockedGet = jest.mocked(apiClient.get);

const envelope = {
  statusCode: 200,
  requestId: 'test-request-id',
  timestamp: new Date().toISOString(),
  data: {
    status: 'ok',
    appName: 'DelFlow',
    environment: 'test',
    version: '0.1.0',
    uptimeSeconds: 1,
    timestamp: new Date().toISOString(),
    checks: {
      database: { status: 'up', responseTimeMs: 2 },
      redis: { status: 'up', responseTimeMs: 1 },
      queue: { status: 'up', responseTimeMs: 1 },
    },
  },
};

describe('health service', () => {
  it('validates the API envelope before returning health data', async () => {
    mockedGet.mockResolvedValue({ data: envelope });
    const result = await getHealth();
    expect(result.status).toBe('ok');
    expect(mockedGet).toHaveBeenCalledWith('/health', { signal: undefined });
  });

  it('rejects malformed API responses', async () => {
    mockedGet.mockResolvedValue({ data: { statusCode: 200, data: { status: 'unknown' } } });
    await expect(getHealth()).rejects.toThrow();
  });
});
