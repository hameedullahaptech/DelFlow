import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { PaginationMetaDto } from '../../projects/dto/project.dto';

export class ListAttachmentsDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 50;
}

export class AttachmentResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  taskId!: string;

  @ApiProperty({ format: 'uuid' })
  uploadedBy!: string;

  @ApiProperty()
  fileName!: string;

  @ApiProperty()
  mimeType!: string;

  @ApiProperty({ description: 'File size in bytes as a decimal string' })
  sizeBytes!: string;

  @ApiProperty()
  createdAt!: Date;
}

export class AttachmentDownloadResponseDto extends AttachmentResponseDto {
  @ApiProperty({ description: 'Short-lived, authorized download location' })
  downloadUrl!: string;

  @ApiProperty({ description: 'ISO timestamp when the download authorization expires' })
  expiresAt!: string;
}

export class AttachmentListResponseDto {
  @ApiProperty({ type: [AttachmentResponseDto] })
  items!: AttachmentResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta!: { total: number; page: number; pageSize: number };
}
