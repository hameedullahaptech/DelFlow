import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { CorrelationHeaders } from '../../../common/interfaces/request-with-id.interface';
import type { NotificationType } from '@prisma/client';

export const NOTIFICATION_EMAIL_TYPES: readonly NotificationType[] = [
  'task_assigned',
  'task_status_changed',
  'comment_mention',
  'due_soon',
  'project_invite',
  'report_ready',
];

export class NotificationEmailJob implements CorrelationHeaders {
  @IsEmail()
  to!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  userName!: string;

  @IsIn(NOTIFICATION_EMAIL_TYPES)
  type!: NotificationType;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  message!: string;

  @IsString()
  @Matches(/^\//)
  @MaxLength(2048)
  actionUrl!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  requestId?: string;
}
