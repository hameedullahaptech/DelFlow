import { Injectable, Optional } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { JsonLoggerService } from '../../common/utils/json-logger.service';
import {
  ALL_PERMISSION_KEYS,
  PERMISSION_CATALOG,
  type PermissionDefinition,
  type PermissionKey,
} from './permission.catalog';

export const PERMISSION_CACHE_PREFIX = 'permissions:effective:';
export const PERMISSION_CATALOG_KEY = 'permissions:catalog';
export const PERMISSION_CACHE_TTL_SECONDS = 300;

@Injectable()
export class PermissionsService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly cache?: CacheService,
    @Optional() private readonly logger?: JsonLoggerService,
  ) {}

  async list(): Promise<readonly PermissionDefinition[]> {
    if (this.cache) {
      try {
        const cached = await this.cache.get<unknown>(PERMISSION_CATALOG_KEY);
        if (
          Array.isArray(cached) &&
          cached.length === PERMISSION_CATALOG.length &&
          cached.every(
            (item) =>
              typeof item === 'object' &&
              item !== null &&
              typeof (item as PermissionDefinition).key === 'string' &&
              this.isValid((item as PermissionDefinition).key),
          )
        ) {
          return cached as PermissionDefinition[];
        }
      } catch (error: unknown) {
        this.warn('Permission catalog cache read failed', error);
      }
    }

    if (this.cache) {
      try {
        await this.cache.set(
          PERMISSION_CATALOG_KEY,
          PERMISSION_CATALOG,
          PERMISSION_CACHE_TTL_SECONDS,
        );
      } catch (error: unknown) {
        this.warn('Permission catalog cache write failed', error);
      }
    }
    return PERMISSION_CATALOG;
  }

  isValid(key: string): key is PermissionKey {
    return (ALL_PERMISSION_KEYS as readonly string[]).includes(key);
  }

  async getEffectivePermissions(userId: string): Promise<PermissionKey[]> {
    const key = `${PERMISSION_CACHE_PREFIX}${userId}`;
    if (this.cache) {
      try {
        const cached = await this.cache.get<unknown>(key);
        if (
          Array.isArray(cached) &&
          cached.every((item) => typeof item === 'string' && this.isValid(item))
        ) {
          return cached as PermissionKey[];
        }
      } catch (error: unknown) {
        this.warn('Effective permission cache read failed', error);
      }
    }

    const assignments = await this.prisma.userRole.findMany({
      where: { userId },
      select: {
        role: {
          select: {
            permissions: { select: { permission: { select: { key: true } } } },
          },
        },
      },
    });

    const keys = new Set<string>();
    for (const assignment of assignments) {
      for (const relation of assignment.role.permissions) {
        keys.add(relation.permission.key);
      }
    }
    const effective = [...keys].filter((key) => this.isValid(key));

    if (this.cache) {
      try {
        await this.cache.set(key, effective, PERMISSION_CACHE_TTL_SECONDS);
      } catch (error: unknown) {
        this.warn('Effective permission cache write failed', error);
      }
    }
    return effective;
  }

  async invalidateUser(userId: string): Promise<void> {
    if (!this.cache) return;
    try {
      await this.cache.delete(`${PERMISSION_CACHE_PREFIX}${userId}`);
    } catch (error: unknown) {
      this.warn(`Effective permission cache invalidation failed for ${userId}`, error);
    }
  }

  async invalidateCatalog(): Promise<void> {
    if (!this.cache) return;
    try {
      await this.cache.delete(PERMISSION_CATALOG_KEY);
    } catch (error: unknown) {
      this.warn('Permission catalog cache invalidation failed', error);
    }
  }

  private warn(message: string, error: unknown): void {
    const detail = error instanceof Error ? error.message : 'unknown error';
    this.logger?.warn(`${message}: ${detail}`, PermissionsService.name);
  }
}
