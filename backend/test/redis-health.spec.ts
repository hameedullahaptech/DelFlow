import type { Redis } from 'ioredis';
import { checkRedisConnection } from '../src/common/utils/redis-health.util';

function fakeClient(ping: () => Promise<unknown>): Redis {
  return { ping } as unknown as Redis;
}

describe('Redis health checks', () => {
  it('reports up for a PONG response', async () => {
    await expect(
      checkRedisConnection(
        fakeClient(async () => 'PONG'),
        100,
      ),
    ).resolves.toMatchObject({
      status: 'up',
    });
  });

  it('sanitizes connection errors', async () => {
    const result = await checkRedisConnection(
      fakeClient(async () => {
        throw new Error('redis://user:password@host');
      }),
      100,
    );
    expect(result.status).toBe('down');
    expect(result.error).toBe('Redis connection unavailable');
  });

  it('does not hang when Redis never responds', async () => {
    const result = await checkRedisConnection(
      fakeClient(() => new Promise<string>(() => undefined)),
      5,
    );
    expect(result.status).toBe('down');
  });
});
