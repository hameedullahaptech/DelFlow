/** Minimal key/value surface required by cross-cutting guards. */
export const REDIS_CACHE_PORT = Symbol('REDIS_CACHE_PORT');

export interface RedisCachePort {
  get(key: string): Promise<string | null>;
  incrementWithExpiry(key: string, ttlSeconds: number): Promise<number>;
}
