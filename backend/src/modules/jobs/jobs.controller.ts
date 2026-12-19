import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../common/decorators/api-success-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PERMISSION_KEYS } from '../permissions/permission.catalog';
import { PaginationMetaDto } from '../projects/dto/project.dto';
import {
  DeadLetterJobItemDto,
  DeadLetterJobListResponseDto,
  FailedJobItemDto,
  FailedJobListResponseDto,
  ListFailedJobsDto,
  RetryJobResponseDto,
} from './dto/jobs.dto';
import { JobsService } from './jobs.service';

@ApiTags('Job operations')
@ApiBearerAuth('access-token')
@ApiExtraModels(
  DeadLetterJobItemDto,
  DeadLetterJobListResponseDto,
  FailedJobItemDto,
  FailedJobListResponseDto,
  PaginationMetaDto,
  RetryJobResponseDto,
)
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiForbiddenResponse({ description: 'Global jobs permission is required' })
@ApiBadRequestResponse({ description: 'Query or identifier is invalid' })
@ApiNotFoundResponse({ description: 'Failed job not found' })
@Controller('admin/jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Get('failed')
  @RequirePermissions(PERMISSION_KEYS.JOBS_READ)
  @ApiOperation({
    summary: 'List redacted failed queue jobs',
    description: 'Payloads, recipient addresses and secrets are never returned by this endpoint.',
  })
  @ApiSuccessResponse(FailedJobListResponseDto, 'Redacted failed jobs')
  async listFailed(@Query() query: ListFailedJobsDto): Promise<FailedJobListResponseDto> {
    const limit = query.limit ?? 50;
    const result = await this.jobs.listFailed(query.queue, limit);
    return {
      items: result.items.map((item) => ({
        id: item.id,
        queueName: item.queueName,
        jobId: item.jobId,
        jobName: item.jobName,
        error: item.error?.slice(0, 500) ?? null,
        attemptsMade: item.attemptsMade,
        retriedAt: item.retriedAt,
        createdAt: item.createdAt,
      })),
      meta: { total: result.total, page: 1, pageSize: limit },
    };
  }

  @Get('dead-letter')
  @RequirePermissions(PERMISSION_KEYS.JOBS_READ)
  @ApiOperation({
    summary: 'Inspect redacted dead-letter queue jobs',
    description:
      'Terminal failures published to the dead-letter queue. Replay uses the failed-job endpoint backed by bullmq_jobs.',
  })
  @ApiSuccessResponse(DeadLetterJobListResponseDto, 'Redacted dead-letter jobs')
  async listDeadLetter(@Query() query: ListFailedJobsDto): Promise<DeadLetterJobListResponseDto> {
    const limit = query.limit ?? 50;
    const result = await this.jobs.listDeadLetter(limit);
    return {
      items: result.items.map((item) => ({
        id: item.id,
        sourceQueue: item.sourceQueue,
        sourceJobId: item.sourceJobId,
        jobName: item.jobName,
        error: item.error?.slice(0, 500) ?? null,
        attemptsMade: item.attemptsMade,
        failedAt: item.failedAt,
        payload: item.payload,
      })),
      meta: { total: result.total, page: 1, pageSize: limit },
    };
  }

  @Post(':id/retry')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(PERMISSION_KEYS.JOBS_RETRY)
  @ApiOperation({
    summary: 'Idempotently replay a redacted failed job',
    description: 'Replays within a five-minute window are treated as already handled.',
  })
  @ApiSuccessResponse(RetryJobResponseDto, 'Replay result')
  retry(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<RetryJobResponseDto> {
    return this.jobs.retry(id, user.id);
  }
}
