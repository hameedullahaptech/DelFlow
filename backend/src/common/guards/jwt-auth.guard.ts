import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JsonLoggerService } from '../utils/json-logger.service';
import { TokenService } from '../services/token.service';
import { REDIS_CACHE_PORT, type RedisCachePort } from '../contracts/cache.port';
import {
  AUTH_IDENTITY_PORT,
  PERMISSION_LOOKUP_PORT,
  type AuthIdentityPort,
  type PermissionLookupPort,
} from '../contracts/identity.port';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import type { AuthenticatedRequest } from '../interfaces/authenticated-request.interface';

export const accessTokenBlacklistKey = (jti: string): string => `delflow:auth:blacklist:${jti}`;

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    @Inject(AUTH_IDENTITY_PORT) private readonly users: AuthIdentityPort,
    @Inject(PERMISSION_LOOKUP_PORT) private readonly permissions: PermissionLookupPort,
    @Inject(REDIS_CACHE_PORT) private readonly redis: RedisCachePort,
    private readonly logger: JsonLoggerService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ') || header.length <= 7) {
      throw new UnauthorizedException('Authentication is required');
    }

    const token = header.slice(7).trim();
    let claims;
    try {
      claims = this.tokens.verifyAccessToken(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    const blacklisted = await this.redis.get(accessTokenBlacklistKey(claims.jti));
    if (blacklisted !== null) {
      throw new UnauthorizedException('Access token has been revoked');
    }

    const user = await this.users.findByIdForAuth(claims.sub);
    if (!user || !user.isActive || user.deletedAt !== null) {
      throw new UnauthorizedException('Account is unavailable');
    }

    const [roles, permissions] = await Promise.all([
      this.users.getRoleNames(user.id),
      this.permissions.getEffectivePermissions(user.id),
    ]);

    request.user = {
      id: user.id,
      email: user.email,
      roles,
      permissions,
      tokenJti: claims.jti,
      tokenExpiresAt: claims.exp ?? 0,
    };
    this.logger.debug(`Authenticated request for user ${user.id}`, JwtAuthGuard.name);
    return true;
  }
}
