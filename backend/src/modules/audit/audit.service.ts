import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CorrelationContextService } from '../../common/services/correlation-context.service';
import { readAuditIp } from '../../common/utils/audit-context';
import { JsonLoggerService } from '../../common/utils/json-logger.service';
import { PrismaService } from '../../database/prisma/prisma.service';

const SENSITIVE_KEY = /(password|secret|token|authorization|filekey|signature|cookie|reseturl)/i;
const MAX_KEYS = 20;
const MAX_VALUE_LENGTH = 200;

export interface AuditLogInput {
  actorId?: string | null;
  projectId?: string | null;
  taskId?: string | null;
  module: string;
  action: string;
  entityId: string;
  oldData?: Record<string, unknown> | null;
  newData?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

function sanitize(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return null;
  if (depth > 3) return '[truncated]';
  if (typeof value === 'string') return value.slice(0, MAX_VALUE_LENGTH);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.slice(0, 10).map((item) => sanitize(item, depth + 1));
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !SENSITIVE_KEY.test(key))
        .slice(0, MAX_KEYS)
        .map(([key, nested]) => [key, sanitize(nested, depth + 1)]),
    );
  }
  return String(value).slice(0, MAX_VALUE_LENGTH);
}

function toJson(
  data: Record<string, unknown> | null | undefined,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (!data) return Prisma.DbNull;
  return sanitize(data) as Prisma.InputJsonValue;
}

/**
 * Durable append-only audit writer. Write failures are logged at the boundary
 * and never fail the business request that produced the event.
 */
@Injectable()
export class AuditService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly correlation: CorrelationContextService,
    private readonly logger: JsonLoggerService,
  ) {}

  async log(input: AuditLogInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: input.actorId ?? null,
          projectId: input.projectId ?? null,
          taskId: input.taskId ?? null,
          module: input.module.slice(0, 50),
          action: input.action.slice(0, 50),
          entityId: input.entityId,
          oldData: toJson(input.oldData),
          newData: toJson(input.newData),
          ipAddress: (input.ipAddress ?? readAuditIp() ?? null)?.slice(0, 45) ?? null,
          requestId: (this.correlation.getId() ?? null)?.slice(0, 128) ?? null,
        },
      });
    } catch (error: unknown) {
      this.logger.error(
        {
          message: 'Durable audit write failed',
          module: input.module,
          action: input.action,
          error: error instanceof Error ? error.message.slice(0, 200) : 'unknown error',
        },
        AuditService.name,
      );
    }
  }
}
