import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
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
import { MAX_ATTACHMENT_BYTES } from './attachment-mime.service';
import {
  AttachmentDownloadResponseDto,
  AttachmentListResponseDto,
  AttachmentResponseDto,
  ListAttachmentsDto,
} from './dto/attachment.dto';
import { AttachmentsService, type UploadedAttachmentFile } from './attachments.service';

@ApiTags('Task attachments')
@ApiBearerAuth('access-token')
@ApiExtraModels(
  PaginationMetaDto,
  AttachmentResponseDto,
  AttachmentDownloadResponseDto,
  AttachmentListResponseDto,
)
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiForbiddenResponse({ description: 'Insufficient global or project permissions' })
@ApiNotFoundResponse({ description: 'Task or attachment not found' })
@Controller()
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Post('tasks/:taskId/attachments')
  @RequirePermissions(PERMISSION_KEYS.ATTACHMENTS_CREATE)
  @UseInterceptors(
    AnyFilesInterceptor({
      limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 10, parts: 20 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    description: 'Up to 10 files, each no larger than 25 MB. Types are detected server-side.',
    schema: {
      type: 'object',
      required: ['files'],
      properties: {
        files: { type: 'array', items: { type: 'string', format: 'binary' } },
      },
    },
  })
  @ApiOperation({
    summary: 'Upload one or more task attachments',
    description: 'Binary content is stored in object storage; PostgreSQL stores metadata only.',
  })
  @ApiSuccessResponse([AttachmentResponseDto], 'Uploaded attachments', HttpStatus.CREATED)
  upload(
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @UploadedFiles() files: unknown,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AttachmentResponseDto[]> {
    const uploads = (Array.isArray(files) ? files : []) as unknown as UploadedAttachmentFile[];
    return this.attachments.upload(taskId, uploads, user.id);
  }

  @Get('tasks/:taskId/attachments')
  @RequirePermissions(PERMISSION_KEYS.ATTACHMENTS_READ)
  @ApiOperation({
    summary: 'List task attachments',
    description:
      'Returns paginated metadata for active attachments on a task the caller can access.',
  })
  @ApiSuccessResponse(AttachmentListResponseDto, 'Paginated attachment metadata')
  list(
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAttachmentsDto,
  ): Promise<AttachmentListResponseDto> {
    return this.attachments.list(taskId, user.id, query);
  }

  @Get('attachments/:id/download')
  @RequirePermissions(PERMISSION_KEYS.ATTACHMENTS_READ)
  @ApiOperation({
    summary: 'Create a short-lived authorized attachment download',
    description:
      'Returns an S3 presigned URL or a local HMAC token URL. Storage keys are never returned.',
  })
  @ApiSuccessResponse(AttachmentDownloadResponseDto, 'Download authorization')
  download(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AttachmentDownloadResponseDto> {
    return this.attachments.download(id, user.id);
  }

  @Get('attachments/:id/content')
  @RequirePermissions(PERMISSION_KEYS.ATTACHMENTS_READ)
  @ApiOperation({
    summary: 'Stream attachment bytes using a short-lived download token',
    description: 'Requires both an authenticated project member and a valid token.',
  })
  async content(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('token') token: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ): Promise<void> {
    const result = await this.attachments.content(id, user.id, token ?? '');
    const safeName = result.fileName.replace(/"/g, '');
    response.setHeader('Content-Type', result.mimeType);
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`,
    );
    response.setHeader('Cache-Control', 'no-store');
    result.stream.getStream().pipe(response);
  }

  @Delete('attachments/:id')
  @RequirePermissions(PERMISSION_KEYS.ATTACHMENTS_DELETE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Soft-delete an attachment and schedule object cleanup',
    description: 'Uploader, owner or manager only; cleanup retries are idempotent.',
  })
  @ApiSuccessResponse(undefined, 'Attachment deleted', HttpStatus.NO_CONTENT)
  softDelete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.attachments.softDelete(id, user.id);
  }
}
