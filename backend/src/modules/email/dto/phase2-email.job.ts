import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { CorrelationHeaders } from '../../../common/interfaces/request-with-id.interface';

export class TaskNotificationEmailJob implements CorrelationHeaders {
  @IsEmail()
  to!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  userName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  taskTitle!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  projectName!: string;

  @IsIn(['created', 'status', 'assignee'])
  changeType!: 'created' | 'status' | 'assignee';

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  actorName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  requestId?: string;
}

export class CommentMentionEmailJob implements CorrelationHeaders {
  @IsEmail()
  to!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  userName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  actorName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  taskTitle!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  projectName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  commentExcerpt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  requestId?: string;
}
