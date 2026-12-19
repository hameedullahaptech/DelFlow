import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash } from 'node:crypto';
import { AppConfigService } from '../../config/app-config.service';
import { REDIS_CACHE_PORT, type RedisCachePort } from '../contracts/cache.port';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { RATE_LIMIT_KEY, type RateLimitMetadata } from '../decorators/rate-limit.decorator';
import type { AuthenticatedRequest } from '../interfaces/authenticated-request.interface';
import { JsonLoggerService } from '../utils/json-logger.service';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(REDIS_CACHE_PORT) private readonly redis: RedisCachePort,
    private readonly logger: JsonLoggerService,
    private readonly config: AppConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets);
    const explicit = this.reflector.getAllAndOverride<RateLimitMetadata>(RATE_LIMIT_KEY, targets);

    try {
      const limit = this.validateLimit(explicit ?? this.defaultLimit());
      const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
      const identity = request.ip || request.socket?.remoteAddress || 'unknown';
      const scope = explicit ? `${context.getClass().name}.${context.getHandler().name}` : 'global';
      const digest = createHash('sha256').update(`${scope}:${identity}`).digest('hex');
      const key = `delflow:rate:${scope.toLowerCase()}:${digest}`;
      const effectiveLimit = this.config.isProduction
        ? limit.limit
        : limit.limit * this.config.rateLimit.devMultiplier;

      const count = await this.redis.incrementWithExpiry(key, limit.windowSeconds);
      if (!Number.isSafeInteger(count) || count < 1) {
        throw new Error('Rate limiter returned an invalid counter');
      }
      if (count > effectiveLimit) {
        if (isPublic && !explicit) {
          this.logger.warn(
            'Global rate limit exceeded for an unauthenticated request',
            RateLimitGuard.name,
          );
        }
        throw new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS);
      }
      return true;
    } catch (error: unknown) {
      if (error instanceof HttpException) throw error;
      this.logger.warn(
        'Rate limiter unavailable; rejecting request to avoid an unprotected authentication attempt',
        RateLimitGuard.name,
      );
      throw new HttpException('Rate limiter unavailable', HttpStatus.SERVICE_UNAVAILABLE);
    }
  }

  private defaultLimit(): RateLimitMetadata {
    return {
      limit: this.config.rateLimit.limit,
      windowSeconds: Math.max(1, Math.ceil(this.config.rateLimit.ttlMs / 1000)),
    };
  }

  private validateLimit(limit: RateLimitMetadata): RateLimitMetadata {
    if (
      !limit ||
      !Number.isSafeInteger(limit.limit) ||
      limit.limit < 1 ||
      !Number.isSafeInteger(limit.windowSeconds) ||
      limit.windowSeconds < 1
    ) {
      throw new Error('Invalid rate-limit metadata');
    }
    return limit;
  }
}
