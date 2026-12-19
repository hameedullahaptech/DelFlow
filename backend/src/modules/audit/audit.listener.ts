import { Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { DomainEvent } from '../../events/domain-event.interface';
import { DOMAIN_EVENTS, type AuditRecordedPayload } from '../../events/domain-events';
import { EventBusService } from '../../events/event-bus.service';
import { AuditService } from './audit.service';

@Injectable()
export class AuditEventListener implements OnApplicationBootstrap, OnModuleDestroy {
  private unsubscribe?: () => void;

  constructor(
    private readonly events: EventBusService,
    private readonly audit: AuditService,
  ) {}

  onApplicationBootstrap(): void {
    this.unsubscribe = this.events.subscribeAsync<DomainEvent<AuditRecordedPayload>>(
      DOMAIN_EVENTS.AUDIT_RECORDED,
      async (event) => {
        await this.audit.log(event.payload);
      },
    );
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
  }
}
