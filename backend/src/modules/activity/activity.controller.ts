import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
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
import { ActivityItemDto, ActivityListResponseDto, ListActivityDto } from './dto/activity.dto';
import { ActivityService } from './activity.service';

@ApiTags('Activity')
@ApiBearerAuth('access-token')
@ApiExtraModels(PaginationMetaDto, ActivityItemDto, ActivityListResponseDto)
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiForbiddenResponse({ description: 'The caller is not a member of this project' })
@ApiNotFoundResponse({ description: 'Project or task not found' })
@ApiBadRequestResponse({ description: 'Identifier or query parameters are invalid' })
@Controller('projects')
export class ProjectActivityController {
  constructor(private readonly activity: ActivityService) {}

  @Get(':projectId/activity')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_READ)
  @ApiOperation({
    summary: 'List membership-scoped project activity',
    description:
      'Only sanitized audit descriptions are returned; raw JSON and IP data are excluded.',
  })
  @ApiSuccessResponse(ActivityListResponseDto, 'Paginated project activity')
  list(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListActivityDto,
  ): Promise<ActivityListResponseDto> {
    return this.activity.listProject(projectId, user.id, query);
  }
}

@ApiTags('Activity')
@ApiBearerAuth('access-token')
@ApiExtraModels(PaginationMetaDto, ActivityItemDto, ActivityListResponseDto)
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiForbiddenResponse({ description: 'The caller is not a member of this project' })
@ApiNotFoundResponse({ description: 'Project or task not found' })
@ApiBadRequestResponse({ description: 'Identifier or query parameters are invalid' })
@Controller('tasks')
export class TaskActivityController {
  constructor(private readonly activity: ActivityService) {}

  @Get(':taskId/activity')
  @RequirePermissions(PERMISSION_KEYS.TASKS_READ)
  @ApiOperation({
    summary: 'List membership-scoped task activity',
    description:
      'Only sanitized audit descriptions are returned; raw JSON and IP data are excluded.',
  })
  @ApiSuccessResponse(ActivityListResponseDto, 'Paginated task activity')
  list(
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListActivityDto,
  ): Promise<ActivityListResponseDto> {
    return this.activity.listTask(taskId, user.id, query);
  }
}
