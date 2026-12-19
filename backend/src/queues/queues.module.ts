import { Module } from '@nestjs/common';
import { BullMQJobRecordingService } from './bullmq-job-recording.service';
import { QueueRegistryService } from './queue-registry.service';
import { WorkerManagerService } from './worker-manager.service';
import { DeadLetterService } from './dead-letter.service';

@Module({
  providers: [
    BullMQJobRecordingService,
    QueueRegistryService,
    WorkerManagerService,
    DeadLetterService,
  ],
  exports: [
    BullMQJobRecordingService,
    QueueRegistryService,
    WorkerManagerService,
    DeadLetterService,
  ],
})
export class QueuesModule {}
