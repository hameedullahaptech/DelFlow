import { Injectable, type OnModuleInit } from '@nestjs/common';
import { JsonLoggerService } from '../common/utils/json-logger.service';
import { ReportsService } from '../modules/reports/reports.service';
import { QUEUE_NAMES } from '../queues/queue.constants';
import { QueueRegistryService } from '../queues/queue-registry.service';
import { WorkerManagerService } from '../queues/worker-manager.service';

interface ReportExportJobData {
  reportExportId?: unknown;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Registers the reports queue processor in the separate worker process. */
@Injectable()
export class ReportExportRegistrar implements OnModuleInit {
  constructor(
    private readonly workers: WorkerManagerService,
    private readonly queues: QueueRegistryService,
    private readonly reports: ReportsService,
    private readonly logger: JsonLoggerService,
  ) {}

  onModuleInit(): void {
    this.workers.registerProcessor(QUEUE_NAMES.REPORTS, async (job) => {
      if (job.name !== 'generate-export') return { skipped: true };
      const data = job.data as ReportExportJobData;
      if (typeof data.reportExportId !== 'string' || !UUID_PATTERN.test(data.reportExportId)) {
        throw new Error('Report export job is missing a valid reportExportId');
      }
      return this.reports.generate(data.reportExportId);
    });

    this.queues.onFailed(QUEUE_NAMES.REPORTS, (event) => {
      if (!UUID_PATTERN.test(event.jobId)) return;
      void this.reports.markFailed(event.jobId, event.failedReason).catch((error: unknown) => {
        this.logger.warn(
          `Report export failure mirror update failed: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
          ReportExportRegistrar.name,
        );
      });
    });
  }
}
