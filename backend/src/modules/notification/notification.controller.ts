import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiExtraModels,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../common/decorators/api-success-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import {
  ListNotificationsDto,
  MarkReadResponseDto,
  NotificationItemDto,
  NotificationListResponseDto,
  UnreadCountResponseDto,
} from './dto/notification.dto';
import { NotificationService } from './notification.service';

@ApiTags('Notifications')
@ApiBearerAuth('access-token')
@ApiExtraModels(
  NotificationItemDto,
  NotificationListResponseDto,
  UnreadCountResponseDto,
  MarkReadResponseDto,
)
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiNotFoundResponse({ description: 'Notification not found for the current user' })
@Controller('notifications')
export class NotificationController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  @ApiOperation({
    summary: 'List notifications for the current user',
    description: 'Results are strictly owned by the authenticated user.',
  })
  @ApiSuccessResponse(NotificationListResponseDto, 'Paginated notifications')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListNotificationsDto,
  ): Promise<NotificationListResponseDto> {
    return this.notifications.list(user.id, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Count unread notifications for the current user' })
  @ApiSuccessResponse(UnreadCountResponseDto, 'Unread notification count')
  unreadCount(@CurrentUser() user: AuthenticatedUser): Promise<UnreadCountResponseDto> {
    return this.notifications.unreadCount(user.id).then((count) => ({ count }));
  }

  @Patch('read-all')
  @ApiOperation({ summary: 'Mark all current-user notifications as read' })
  @ApiSuccessResponse(MarkReadResponseDto, 'Number of notifications updated')
  markAllRead(@CurrentUser() user: AuthenticatedUser): Promise<MarkReadResponseDto> {
    return this.notifications.markAllRead(user.id).then((updated) => ({ updated }));
  }

  @Patch(':id/read')
  @ApiBadRequestResponse({ description: 'Notification ID must be a UUID' })
  @ApiOperation({ summary: 'Mark one owned notification as read' })
  @ApiSuccessResponse(NotificationItemDto, 'Updated notification')
  markRead(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<NotificationItemDto> {
    return this.notifications.markRead(user.id, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBadRequestResponse({ description: 'Notification ID must be a UUID' })
  @ApiOperation({ summary: 'Permanently delete one owned notification' })
  async delete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.notifications.delete(user.id, id);
  }
}
