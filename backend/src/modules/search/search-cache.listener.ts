import { Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { JsonLoggerService } from '../../common/utils/json-logger.service';
import { DOMAIN_EVENTS } from '../../events/domain-events';
import { EventBusService } from '../../events/event-bus.service';
import { SearchService } from './search.service';

const INVALIDATING_EVENTS: readonly string[] = [
  DOMAIN_EVENTS.TASK_CREATED,
  DOMAIN_EVENTS.TASK_UPDATED,
  DOMAIN_EVENTS.TASK_DELETED,
  DOMAIN_EVENTS.COMMENT_CREATED,
  DOMAIN_EVENTS.PROJECT_CREATED,
  DOMAIN_EVENTS.PROJECT_UPDATED,
  DOMAIN_EVENTS.PROJECT_DELETED,
  DOMAIN_EVENTS.PROJECT_MEMBER_ADDED,
  DOMAIN_EVENTS.PROJECT_MEMBER_REMOVED,
  DOMAIN_EVENTS.PROJECT_MEMBER_ROLE_CHANGED,
];

@Injectable()
export class SearchCacheListener implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly unsubscribers: (() => void)[] = [];

  constructor(
    private readonly events: EventBusService,
    private readonly search: SearchService,
    private readonly logger: JsonLoggerService,
  ) {}

  onApplicationBootstrap(): void {
    for (const type of INVALIDATING_EVENTS) {
      this.unsubscribers.push(
        this.events.subscribe(type, () => {
          void this.search.invalidateCache().catch((error: unknown) => {
            this.logger.warn(
              `Search cache invalidation failed for ${type}: ${
                error instanceof Error ? error.message : 'unknown error'
              }`,
              SearchCacheListener.name,
            );
          });
        }),
      );
    }
  }

  onModuleDestroy(): void {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers.length = 0;
  }
}
