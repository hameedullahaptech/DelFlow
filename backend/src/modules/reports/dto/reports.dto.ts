import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TaskPriority, TaskStatus } from '@prisma/client';
import {
  Allow,
  IsDateString,
  IsIn,
  IsOptional,
  IsUUID,
  Matches,
  ValidateIf,
} from 'class-validator';

export const REPORT_FORMATS = ['csv', 'pdf'] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class ReportSummaryQueryDto {
  @ApiPropertyOptional({ example: '2026-01-01', pattern: DATE_PATTERN.source })
  @IsOptional()
  @Matches(DATE_PATTERN)
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-01-31', pattern: DATE_PATTERN.source })
  @IsOptional()
  @Matches(DATE_PATTERN)
  @IsDateString()
  to?: string;
}

export class CreateReportExportDto {
  @ApiProperty({ enum: REPORT_FORMATS })
  @IsIn(REPORT_FORMATS)
  format!: ReportFormat;

  @ApiPropertyOptional({ example: '2026-01-01' })
  @IsOptional()
  @Matches(DATE_PATTERN)
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-01-31' })
  @IsOptional()
  @Matches(DATE_PATTERN)
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ enum: ['all', ...Object.values(TaskStatus)] })
  @IsOptional()
  @IsIn(['all', ...Object.values(TaskStatus)])
  status?: 'all' | TaskStatus;

  @ApiPropertyOptional({ enum: ['all', ...Object.values(TaskPriority)] })
  @IsOptional()
  @IsIn(['all', ...Object.values(TaskPriority)])
  priority?: 'all' | TaskPriority;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @Allow()
  @ValidateIf((_object, value: unknown) => value !== null && value !== undefined)
  @IsUUID('4')
  assigneeId?: string | null;
}

export type ReportJobStatus = 'waiting' | 'active' | 'completed' | 'failed' | 'delayed';

export class ReportExportResponseDto {
  @ApiProperty({ format: 'uuid' })
  jobId!: string;

  @ApiProperty({ enum: ['waiting', 'active', 'completed', 'failed', 'delayed'] })
  status!: ReportJobStatus;

  @ApiProperty({ enum: REPORT_FORMATS })
  format!: ReportFormat;

  @ApiProperty({ format: 'uuid' })
  projectId!: string;

  @ApiProperty({ format: 'date-time' })
  requestedAt!: string;

  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  completedAt!: string | null;

  @ApiPropertyOptional({ nullable: true })
  rowCount!: number | null;

  @ApiPropertyOptional({ nullable: true })
  downloadUrl!: string | null;

  @ApiPropertyOptional({ nullable: true })
  errorMessage!: string | null;
}

export class ReportPeriodDto {
  @ApiProperty({ example: '2026-01-01' })
  from!: string;

  @ApiProperty({ example: '2026-01-31' })
  to!: string;
}

export class ReportTotalsDto {
  @ApiProperty() tasks!: number;
  @ApiProperty() completed!: number;
  @ApiProperty() open!: number;
  @ApiProperty() overdue!: number;
  @ApiProperty() completionRate!: number;
}

export class CompletionPointDto {
  @ApiProperty() date!: string;
  @ApiProperty() completed!: number;
  @ApiProperty() created!: number;
  @ApiProperty() remaining!: number;
}

export class BurndownPointDto {
  @ApiProperty() date!: string;
  @ApiProperty() remaining!: number;
  @ApiProperty() ideal!: number;
}

export class WorkloadMemberDto {
  @ApiProperty({ format: 'uuid', nullable: true })
  userId!: string | null;

  @ApiProperty() name!: string;
  @ApiProperty() open!: number;
  @ApiProperty() inProgress!: number;
  @ApiProperty() overdue!: number;
  @ApiProperty() total!: number;
}

export class OverdueTaskDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty() title!: string;

  @ApiProperty({ nullable: true })
  dueDate!: string | null;

  @ApiProperty({ enum: TaskStatus })
  status!: TaskStatus;

  @ApiProperty({ enum: TaskPriority })
  priority!: TaskPriority;

  @ApiProperty({ format: 'uuid', nullable: true })
  assigneeId!: string | null;

  @ApiProperty({ nullable: true })
  assigneeName!: string | null;
}

export class ReportHistoryDto {
  @ApiProperty() statusTransitionsAvailable!: boolean;
  @ApiProperty() note!: string;
}

export class ReportSummaryDto {
  @ApiProperty({ format: 'uuid' })
  projectId!: string;

  @ApiProperty({ type: ReportPeriodDto })
  period!: ReportPeriodDto;

  @ApiProperty({ type: ReportTotalsDto })
  totals!: ReportTotalsDto;

  @ApiProperty({ type: [CompletionPointDto] })
  completionOverTime!: CompletionPointDto[];

  @ApiProperty({ type: [BurndownPointDto] })
  burndown!: BurndownPointDto[];

  @ApiProperty({ type: [WorkloadMemberDto] })
  workload!: WorkloadMemberDto[];

  @ApiProperty({ type: [OverdueTaskDto] })
  overdueTasks!: OverdueTaskDto[];

  @ApiProperty({ type: ReportHistoryDto })
  history!: ReportHistoryDto;
}
