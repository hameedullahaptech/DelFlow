import { Injectable } from '@nestjs/common';
import { CorrelationContextService } from './correlation-context.service';
import { JsonLoggerService } from '../utils/json-logger.service';

export type AuthAuditAction =
  | 'auth.login.success'
  | 'auth.login.failure'
  | 'auth.login.locked'
  | 'auth.refresh.success'
  | 'auth.refresh.replay'
  | 'auth.logout'
  | 'auth.password_reset.requested'
  | 'auth.password_reset.completed'
  | 'user.created'
  | 'user.updated'
  | 'user.deactivated'
  | 'user.reactivated'
  | 'user.soft_deleted'
  | 'role.created'
  | 'role.updated'
  | 'role.deleted'
  | 'role.assigned'
  | 'role.removed';

export interface AuthAuditFields {
  actorId?: string;
  userId?: string;
  targetId?: string;
  role?: string;
  reason?: string;
}

const ALLOWED_FIELDS = ['actorId', 'userId', 'targetId', 'role', 'reason'] as const;

/**
 * Minimal structured audit surface for Phase 1. This deliberately does not
 * implement the Phase 3 Activity Logs feature; it only emits safe, sanitized
 * authentication and administrative events through the existing JSON logger.
 */
@Injectable()
export class AuthAuditService {
  constructor(
    private readonly logger: JsonLoggerService,
    private readonly correlation: CorrelationContextService,
  ) {}

  record(action: AuthAuditAction, fields: AuthAuditFields = {}): void {
    const safe: Record<string, string> = {};
    for (const key of ALLOWED_FIELDS) {
      const value = fields[key];
      if (typeof value === 'string' && value.length <= 128) {
        safe[key] = value;
      }
    }
    const requestId = this.correlation.getId();
    if (requestId && requestId.length <= 128) safe.requestId = requestId;
    this.logger.log(
      JSON.stringify({
        type: 'audit',
        action,
        timestamp: new Date().toISOString(),
        ...safe,
      }),
      AuthAuditService.name,
    );
  }
}
