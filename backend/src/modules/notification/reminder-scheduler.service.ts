import { Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { JsonLoggerService } from '../../common/utils/json-logger.service';
import { QUEUE_NAMES } from '../../queues/queue.constants';
import { QueueRegistryService } from '../../queues/queue-registry.service';
import type { DomainEvent } from '../../events/domain-event.interface';
import { DOMAIN_EVENTS, type TaskDomainEventPayload } from '../../events/domain-events';
import { EventBusService } from '../../events/event-bus.service';

function reminderJobId(taskId: string): string {
  return `due:${taskId}`;
}

@Injectable()
export class ReminderSchedulerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly unsubscribers: (() => void)[] = [];

  constructor(
    private readonly events: EventBusService,
    private readonly queues: QueueRegistryService,
    private readonly logger: JsonLoggerService,
  ) {}

  onApplicationBootstrap(): void {
    this.subscribe<TaskDomainEventPayload>(DOMAIN_EVENTS.TASK_CREATED, async (payload) => {
      await this.schedule(payload);
    });
    this.subscribe<TaskDomainEventPayload>(DOMAIN_EVENTS.TASK_UPDATED, async (payload) => {
      await this.schedule(payload);
    });
    this.subscribe<TaskDomainEventPayload>(DOMAIN_EVENTS.TASK_DELETED, async (payload) => {
      await this.cancel(payload.taskId);
    });
  }

  onModuleDestroy(): void {
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers.length = 0;
  }

  private subscribe<TPayload>(type: string, handler: (payload: TPayload) => Promise<void>): void {
    this.unsubscribers.push(
      this.events.subscribeAsync<DomainEvent<TPayload>>(type, async (event) => {
        try {
          await handler(event.payload);
        } catch (error: unknown) {
          this.logger.warn(
            `Reminder scheduling failed for ${type}: ${
              error instanceof Error ? error.message : 'unknown error'
            }`,
            ReminderSchedulerService.name,
          );
        }
      }),
    );
  }

  private async schedule(payload: TaskDomainEventPayload): Promise<void> {
    const queue = this.queues.get(QUEUE_NAMES.REMINDERS);
    const jobId = reminderJobId(payload.taskId);
    await queue.remove(jobId);
    if (!payload.dueDate || payload.status === 'done') return;

    const dueAt = new Date(`${payload.dueDate.slice(0, 10)}T00:00:00.000Z`).getTime();
    if (!Number.isFinite(dueAt)) return;
    const delay = Math.max(0, dueAt - 24 * 60 * 60 * 1000 - Date.now());
    await this.queues.add(
      QUEUE_NAMES.REMINDERS,
      'due-soon',
      {
        taskId: payload.taskId,
        projectId: payload.projectId,
        dueDate: payload.dueDate,
      },
      { jobId, delay, attempts: 5, backoff: { type: 'exponential', delay: 2000 } },
    );
  }

  private async cancel(taskId: string): Promise<void> {
    await this.queues.get(QUEUE_NAMES.REMINDERS).remove(reminderJobId(taskId));
  }
}
