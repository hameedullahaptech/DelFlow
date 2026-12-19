import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import type { DependencyHealth } from '../../health/health.types';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  async checkHealth(): Promise<DependencyHealth> {
    const startedAt = Date.now();
    try {
      const result = await this.$queryRaw<Array<{ ok: number }>>`SELECT 1 AS ok`;
      if (result.length !== 1 || result[0]?.ok !== 1) {
        throw new Error('Unexpected database health response');
      }
      return { status: 'up', responseTimeMs: Date.now() - startedAt };
    } catch {
      // Connection details must never be exposed to callers.
      return {
        status: 'down',
        responseTimeMs: Date.now() - startedAt,
        error: 'Database connection unavailable',
      };
    }
  }
}
