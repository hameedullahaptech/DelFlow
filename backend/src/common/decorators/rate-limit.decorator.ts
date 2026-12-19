import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_KEY = 'delflow:rate-limit';

export interface RateLimitMetadata {
  limit: number;
  windowSeconds: number;
}

export const RateLimit = (limit: number, windowSeconds: number) =>
  SetMetadata(RATE_LIMIT_KEY, { limit, windowSeconds } satisfies RateLimitMetadata);
