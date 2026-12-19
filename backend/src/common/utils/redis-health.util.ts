import type { Redis } from 'ioredis';
import type { DependencyHealthResult } from '../contracts/health.contract';

export async function checkRedisConnection(
  client: Redis,
  timeoutMs: number,
): Promise<DependencyHealthResult> {
  const startedAt = Date.now();
  let timer: NodeJS.Timeout | undefined;

  try {
    const result = await Promise.race([
      client.ping(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Redis ping timed out')), timeoutMs);
      }),
    ]);
    if (result !== 'PONG') {
      throw new Error('Unexpected Redis health response');
    }
    return { status: 'up', responseTimeMs: Date.now() - startedAt };
  } catch {
    // Never propagate connection strings, passwords, or driver details to callers.
    return {
      status: 'down',
      responseTimeMs: Date.now() - startedAt,
      error: 'Redis connection unavailable',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
