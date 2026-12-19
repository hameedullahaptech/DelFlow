import { Injectable, type OnModuleInit } from '@nestjs/common';
import { JsonLoggerService } from '../common/utils/json-logger.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { createDomainEvent, DOMAIN_EVENTS } from '../events/domain-events';
import { EventBusService } from '../events/event-bus.service';
import { QueueRegistryService } from '../queues/queue-registry.service';
import { QUEUE_NAMES } from '../queues/queue.constants';
import { WorkerManagerService } from '../queues/worker-manager.service';

interface DueSoonJobData {
  taskId?: string;
  projectId?: string;
  dueDate?: string;
}

@Injectable()
export class ReminderProcessorRegistrar implements OnModuleInit {
  constructor(
    private readonly workers: WorkerManagerService,
    private readonly queues: QueueRegistryService,
    private readonly prisma: PrismaService,
    private readonly events: EventBusService,
    private readonly logger: JsonLoggerService,
  ) {}

  onModuleInit(): void {
    this.workers.registerProcessor(QUEUE_NAMES.REMINDERS, async (job) => {
      if (job.name !== 'due-soon') return { skipped: true };
      const data = job.data as DueSoonJobData;
      if (!data.taskId || !data.projectId || !data.dueDate) return { skipped: true };

      const task = await this.prisma.task.findFirst({
        where: {
          id: data.taskId,
          projectId: data.projectId,
          deletedAt: null,
          status: { not: 'done' },
        },
        select: { id: true, projectId: true, dueDate: true },
      });
      if (!task?.dueDate) return { skipped: true };
      const dueDate = task.dueDate.toISOString().slice(0, 10);
      if (dueDate !== data.dueDate.slice(0, 10)) return { skipped: true };

      await this.events.publishAsync(
        createDomainEvent(
          DOMAIN_EVENTS.TASK_DUE_SOON,
          {
            taskId: task.id,
            projectId: task.projectId,
            dueDate,
            jobId: String(job.id),
          },
          typeof (job.data as { requestId?: unknown }).requestId === 'string'
            ? (job.data as { requestId: string }).requestId
            : undefined,
        ),
      );
      return { emitted: true };
    });

    this.queues.onFailed(QUEUE_NAMES.REMINDERS, (event) => {
      this.logger.error(
        JSON.stringify({
          event: 'reminder.job.failed',
          queue: event.queue,
          jobId: event.jobId,
          failedReason: event.failedReason.slice(0, 200),
        }),
        ReminderProcessorRegistrar.name,
      );
    });
  }
}
