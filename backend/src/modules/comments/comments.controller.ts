import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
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
  CommentListResponseDto,
  CommentResponseDto,
  CreateCommentDto,
  ListCommentsDto,
  UpdateCommentDto,
} from './dto/comment.dto';
import { CommentsService } from './comments.service';

@ApiTags('Task comments')
@ApiBearerAuth('access-token')
@ApiExtraModels(PaginationMetaDto, CommentResponseDto, CommentListResponseDto)
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiForbiddenResponse({ description: 'Insufficient global or project permissions' })
@ApiNotFoundResponse({ description: 'Task or comment not found' })
@ApiBadRequestResponse({ description: 'Invalid comment payload' })
@Controller()
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Get('tasks/:taskId/comments')
  @RequirePermissions(PERMISSION_KEYS.COMMENTS_READ)
  @ApiOperation({
    summary: 'List non-deleted comments on a task',
    description: 'Returns active comments only to an active member of the owning project.',
  })
  @ApiSuccessResponse(CommentListResponseDto, 'Paginated comments')
  list(
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListCommentsDto,
  ): Promise<CommentListResponseDto> {
    return this.comments.list(taskId, user.id, query);
  }

  @Post('tasks/:taskId/comments')
  @RequirePermissions(PERMISSION_KEYS.COMMENTS_CREATE)
  @ApiOperation({
    summary: 'Add a comment to a task',
    description:
      'Content is sanitized to basic Markdown. @mentions must resolve to active project members.',
  })
  @ApiSuccessResponse(CommentResponseDto, 'Created comment', HttpStatus.CREATED)
  create(
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() input: CreateCommentDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CommentResponseDto> {
    return this.comments.create(taskId, input, user.id);
  }

  @Patch('comments/:id')
  @RequirePermissions(PERMISSION_KEYS.COMMENTS_UPDATE)
  @ApiOperation({
    summary: 'Edit an own comment',
    description: 'The author window is 15 minutes from creation.',
  })
  @ApiSuccessResponse(CommentResponseDto, 'Updated comment')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateCommentDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CommentResponseDto> {
    return this.comments.update(id, input, user.id);
  }

  @Delete('comments/:id')
  @RequirePermissions(PERMISSION_KEYS.COMMENTS_DELETE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Soft-delete a comment',
    description: 'Authors may delete within 15 minutes; owners and managers may delete anytime.',
  })
  @ApiSuccessResponse(undefined, 'Comment deleted', HttpStatus.NO_CONTENT)
  softDelete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.comments.softDelete(id, user.id);
  }
}
