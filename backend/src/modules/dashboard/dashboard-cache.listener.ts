import { Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { DomainEvent } from '../../events/domain-event.interface';
import {
  DOMAIN_EVENTS,
  type AuditRecordedPayload,
  type NotificationDomainEventPayload,
  type ProjectDomainEventPayload,
  type ProjectMemberDomainEventPayload,
  type TaskDomainEventPayload,
} from '../../events/domain-events';
import { EventBusService } from '../../events/event-bus.service';
import { DashboardService } from './dashboard.service';

@Injectable()
export class DashboardCacheListener implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly unsubscribers: (() => void)[] = [];

  constructor(
    private readonly events: EventBusService,
    private readonly dashboard: DashboardService,
  ) {}

  onApplicationBootstrap(): void {
    for (const type of [
      DOMAIN_EVENTS.TASK_CREATED,
      DOMAIN_EVENTS.TASK_UPDATED,
      DOMAIN_EVENTS.TASK_DELETED,
    ]) {
      this.subscribe<TaskDomainEventPayload>(type, async (payload) => {
        await this.dashboard.invalidateProject(payload.projectId, [payload.actorId]);
      });
    }
    for (const type of [
      DOMAIN_EVENTS.PROJECT_CREATED,
      DOMAIN_EVENTS.PROJECT_UPDATED,
      DOMAIN_EVENTS.PROJECT_DELETED,
    ]) {
      this.subscribe<ProjectDomainEventPayload>(type, async (payload) => {
        await this.dashboard.invalidateProject(payload.projectId, [payload.actorId]);
      });
    }
    for (const type of [
      DOMAIN_EVENTS.PROJECT_MEMBER_ADDED,
      DOMAIN_EVENTS.PROJECT_MEMBER_REMOVED,
      DOMAIN_EVENTS.PROJECT_MEMBER_ROLE_CHANGED,
    ]) {
      this.subscribe<ProjectMemberDomainEventPayload>(type, async (payload) => {
        await this.dashboard.invalidateProject(payload.projectId, [
          payload.actorId,
          payload.userId,
        ]);
      });
    }
    for (const type of [
      DOMAIN_EVENTS.NOTIFICATION_CREATED,
      DOMAIN_EVENTS.NOTIFICATION_READ,
      DOMAIN_EVENTS.NOTIFICATION_DELETED,
    ]) {
      this.subscribe<NotificationDomainEventPayload>(type, async (payload) => {
        await this.dashboard.invalidate(payload.userId);
      });
    }
    this.subscribe<AuditRecordedPayload>(DOMAIN_EVENTS.AUDIT_RECORDED, async (payload) => {
      if (!payload.projectId) {
        if (payload.actorId) await this.dashboard.invalidate(payload.actorId);
        return;
      }
      await this.dashboard.invalidateProject(
        payload.projectId,
        payload.actorId ? [payload.actorId] : [],
      );
    });
  }

  onModuleDestroy(): void {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers.length = 0;
  }

  private subscribe<TPayload>(type: string, handler: (payload: TPayload) => Promise<void>): void {
    this.unsubscribers.push(
      this.events.subscribeAsync<DomainEvent<TPayload>>(type, async (event) => {
        await handler(event.payload);
      }),
    );
  }
}
