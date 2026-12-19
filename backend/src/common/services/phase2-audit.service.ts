import { Injectable } from '@nestjs/common';
import { CorrelationContextService } from './correlation-context.service';
import { JsonLoggerService } from '../utils/json-logger.service';

export interface Phase2AuditFields {
  actorId: string;
  entityType: string;
  entityId: string;
  oldData?: Record<string, unknown>;
  newData?: Record<string, unknown>;
  reason?: string;
}

const SENSITIVE_KEY = /(password|secret|token|authorization|filekey|signature|cookie)/i;
const MAX_KEYS = 20;
const MAX_VALUE_LENGTH = 200;

function sanitizeValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.slice(0, MAX_VALUE_LENGTH);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => sanitizeValue(item));
  }
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !SENSITIVE_KEY.test(key))
        .slice(0, MAX_KEYS)
        .map(([key, nested]) => [key, sanitizeValue(nested)]),
    );
  }
  return String(value).slice(0, MAX_VALUE_LENGTH);
}

function sanitizeData(
  data: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!data) return undefined;
  return Object.fromEntries(
    Object.entries(data)
      .filter(([key]) => !SENSITIVE_KEY.test(key))
      .slice(0, MAX_KEYS)
      .map(([key, value]) => [key, sanitizeValue(value)]),
  );
}

/**
 * Phase 2 domain audit surface. It deliberately writes safe structured log
 * events rather than implementing the Phase 3 Activity Logs module. Binary
 * content, secrets and storage keys are never included.
 */
@Injectable()
export class Phase2AuditService {
  constructor(
    private readonly correlation: CorrelationContextService,
    private readonly logger: JsonLoggerService,
  ) {}

  record(action: string, fields: Phase2AuditFields): void {
    this.logger.log(
      JSON.stringify({
        event: `phase2.${action}`,
        module: 'phase2',
        action,
        actorId: fields.actorId,
        requestId: this.correlation.getId() ?? null,
        entityType: fields.entityType,
        entityId: fields.entityId,
        ...(sanitizeData(fields.oldData) ? { oldData: sanitizeData(fields.oldData) } : {}),
        ...(sanitizeData(fields.newData) ? { newData: sanitizeData(fields.newData) } : {}),
        ...(fields.reason ? { reason: fields.reason.slice(0, MAX_VALUE_LENGTH) } : {}),
      }),
      Phase2AuditService.name,
    );
  }
}
