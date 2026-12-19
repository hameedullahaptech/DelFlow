import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { PaginationMetaDto } from '../../projects/dto/project.dto';

export const NOTIFICATION_TYPES: readonly NotificationType[] = [
  NotificationType.task_assigned,
  NotificationType.task_status_changed,
  NotificationType.comment_mention,
  NotificationType.due_soon,
  NotificationType.project_invite,
];

function toBoolean({ value }: { value: unknown }): boolean | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  return String(value).toLowerCase() === 'true';
}

export class ListNotificationsDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;

  @ApiPropertyOptional({ enum: NOTIFICATION_TYPES })
  @IsOptional()
  @IsIn(NOTIFICATION_TYPES)
  type?: NotificationType;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  unreadOnly?: boolean = false;
}

export class NotificationPayloadDto {
  @ApiProperty()
  title!: string;

  @ApiProperty()
  message!: string;

  @ApiProperty()
  actionUrl!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  taskId?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  projectId?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  actorId?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  memberId?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  commentId?: string;

  @ApiPropertyOptional({ nullable: true })
  commentPreview?: string;

  @ApiPropertyOptional({ nullable: true })
  oldStatus?: string;

  @ApiPropertyOptional({ nullable: true })
  newStatus?: string;

  @ApiPropertyOptional({ nullable: true })
  oldPriority?: string;

  @ApiPropertyOptional({ nullable: true })
  newPriority?: string;

  @ApiPropertyOptional({ nullable: true })
  dueDate?: string;
}

export class NotificationItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ enum: NOTIFICATION_TYPES })
  type!: NotificationType;

  @ApiProperty({ type: NotificationPayloadDto })
  payload!: NotificationPayloadDto;

  @ApiProperty()
  isRead!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}

export class NotificationListResponseDto {
  @ApiProperty({ type: [NotificationItemDto] })
  items!: NotificationItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: PaginationMetaDto;
}

export class UnreadCountResponseDto {
  @ApiProperty()
  count!: number;
}

export class MarkReadResponseDto {
  @ApiProperty()
  updated!: number;
}
