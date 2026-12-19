import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const SEARCH_TYPES = ['task', 'project', 'comment'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export class SearchQueryDto {
  @ApiProperty({ example: 'login', minLength: 1, maxLength: 200 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  q!: string;

  @ApiPropertyOptional({ example: 'task,project', description: 'Comma-separated result groups' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string'
      ? value
          .split(',')
          .map((item) => item.trim().toLowerCase())
          .filter((item) => item.length > 0)
      : value,
  )
  @IsArray()
  @ArrayNotEmpty()
  @IsIn(SEARCH_TYPES, { each: true })
  type?: SearchType[];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  projectId?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 20;
}

export class SearchMetaDto {
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
}

export class ProjectSearchResultDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true }) description!: string | null;
  @ApiProperty({ enum: ['project'] }) type!: 'project';
}

export class TaskSearchResultDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ nullable: true }) description!: string | null;
  @ApiProperty({ format: 'uuid' }) projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty({ enum: ['todo', 'in_progress', 'in_review', 'done'] }) status!: string;
  @ApiProperty({ enum: ['task'] }) type!: 'task';
}

export class CommentSearchResultDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) taskId!: string;
  @ApiProperty({ format: 'uuid' }) projectId!: string;
  @ApiProperty() preview!: string;
  @ApiProperty({ enum: ['comment'] }) type!: 'comment';
}

export class SearchResponseDto {
  @ApiProperty() query!: string;
  @ApiProperty() normalizedQuery!: string;
  @ApiProperty({ type: SearchMetaDto }) meta!: SearchMetaDto;
  @ApiProperty({ type: [ProjectSearchResultDto] }) projects!: ProjectSearchResultDto[];
  @ApiProperty({ type: [TaskSearchResultDto] }) tasks!: TaskSearchResultDto[];
  @ApiProperty({ type: [CommentSearchResultDto] }) comments!: CommentSearchResultDto[];
}
