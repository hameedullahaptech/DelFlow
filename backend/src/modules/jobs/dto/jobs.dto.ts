import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ALL_QUEUE_NAMES } from '../../../queues/queue.constants';
import { PaginationMetaDto } from '../../projects/dto/project.dto';

export class ListFailedJobsDto {
  @ApiPropertyOptional({ enum: ALL_QUEUE_NAMES })
  @IsOptional()
  @IsIn(ALL_QUEUE_NAMES)
  queue?: string;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;
}

export class FailedJobItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  queueName!: string;

  @ApiProperty()
  jobId!: string;

  @ApiProperty()
  jobName!: string;

  @ApiProperty()
  error!: string | null;

  @ApiProperty()
  attemptsMade!: number;

  @ApiProperty({ format: 'date-time', nullable: true })
  retriedAt!: Date | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}

export class FailedJobListResponseDto {
  @ApiProperty({ type: [FailedJobItemDto] })
  items!: FailedJobItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}

export class DeadLetterJobItemDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  sourceQueue!: string;

  @ApiProperty()
  sourceJobId!: string;

  @ApiProperty()
  jobName!: string;

  @ApiProperty()
  error!: string | null;

  @ApiProperty()
  attemptsMade!: number;

  @ApiProperty({ format: 'date-time', nullable: true })
  failedAt!: string | null;

  @ApiProperty({ type: Object, description: 'Redacted, bounded inspection payload' })
  payload!: Record<string, unknown>;
}

export class DeadLetterJobListResponseDto {
  @ApiProperty({ type: [DeadLetterJobItemDto] })
  items!: DeadLetterJobItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}

export class RetryJobResponseDto {
  @ApiProperty()
  retried!: boolean;
}
