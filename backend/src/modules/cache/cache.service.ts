import { Injectable } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';

const KEY_PREFIX = 'delflow:cache:';

@Injectable()
export class CacheService {
  constructor(private readonly redis: RedisService) {}

  private key(key: string): string {
    return `${KEY_PREFIX}${key}`;
  }

  async get<T>(key: string): Promise<T | null> {
    const raw = await this.redis.connection.get(this.key(key));
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async set<T>(key: string, value: T, ttlSeconds = 300): Promise<void> {
    await this.redis.connection.set(this.key(key), JSON.stringify(value), 'EX', ttlSeconds);
  }

  async delete(key: string): Promise<void> {
    await this.redis.connection.del(this.key(key));
  }

  async exists(key: string): Promise<boolean> {
    return (await this.redis.connection.exists(this.key(key))) === 1;
  }

  /**
   * Cursor-based prefix invalidation avoids KEYS on a shared cache instance.
   * Returns the number of removed keys so callers can observe cache churn.
   */
  async deleteByPrefix(prefix: string): Promise<number> {
    const stream = this.redis.connection.scanStream({
      match: `${this.key(prefix)}*`,
      count: 100,
    });
    let deleted = 0;
    for await (const keys of stream) {
      const batch = (keys as string[]).filter((key) => key.startsWith(this.key(prefix)));
      if (batch.length === 0) continue;
      await this.redis.connection.del(...batch);
      deleted += batch.length;
    }
    return deleted;
  }
}
