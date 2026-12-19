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
import { TaskPriority, TaskStatus } from '@prisma/client';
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
  CreateTaskDto,
  ListTasksDto,
  TaskListResponseDto,
  TaskResponseDto,
  UpdateTaskDto,
  UpdateTaskPriorityDto,
  UpdateTaskStatusDto,
} from './dto/task.dto';
import { TasksService } from './tasks.service';

@ApiTags('Tasks')
@ApiBearerAuth('access-token')
@ApiExtraModels(PaginationMetaDto, TaskResponseDto, TaskListResponseDto)
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiForbiddenResponse({ description: 'Insufficient global or project permissions' })
@ApiNotFoundResponse({ description: 'Project or task not found' })
@ApiBadRequestResponse({ description: 'Invalid task payload or query' })
@Controller()
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get('projects/:projectId/tasks')
  @RequirePermissions(PERMISSION_KEYS.TASKS_READ)
  @ApiOperation({
    summary: 'List tasks in a project',
    description:
      'Supports status, priority, assignee, search, due-date, sort and pagination filters.',
  })
  @ApiSuccessResponse(TaskListResponseDto, 'Paginated tasks')
  list(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListTasksDto,
  ): Promise<TaskListResponseDto> {
    return this.tasks.list(projectId, user.id, query);
  }

  @Post('projects/:projectId/tasks')
  @RequirePermissions(PERMISSION_KEYS.TASKS_CREATE)
  @ApiOperation({
    summary: 'Create a task in a project',
    description:
      'Requires tasks:create and an active project membership; archived projects reject writers except owners.',
  })
  @ApiSuccessResponse(TaskResponseDto, 'Created task', HttpStatus.CREATED)
  create(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() input: CreateTaskDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TaskResponseDto> {
    return this.tasks.create(projectId, input, user.id);
  }

  @Get('tasks/:id')
  @RequirePermissions(PERMISSION_KEYS.TASKS_READ)
  @ApiOperation({
    summary: 'Get task detail',
    description: 'Returns task detail only to an active member of the owning project.',
  })
  @ApiSuccessResponse(TaskResponseDto, 'Task detail')
  findById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TaskResponseDto> {
    return this.tasks.findById(id, user.id);
  }

  @Patch('tasks/:id')
  @RequirePermissions(PERMISSION_KEYS.TASKS_UPDATE)
  @ApiOperation({
    summary: 'Update task details',
    description: 'Only actual field changes are audited; done stamps completed_at.',
  })
  @ApiSuccessResponse(TaskResponseDto, 'Updated task')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateTaskDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TaskResponseDto> {
    return this.tasks.update(id, input, user.id);
  }

  @Patch('tasks/:id/status')
  @RequirePermissions(PERMISSION_KEYS.TASKS_UPDATE)
  @ApiOperation({
    summary: 'Change task status',
    description: 'Status transitions are unrestricted; done stamps completed_at.',
  })
  @ApiSuccessResponse(TaskResponseDto, 'Updated task')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateTaskStatusDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TaskResponseDto> {
    const status: TaskStatus = input.status;
    return this.tasks.updateStatus(id, status, user.id);
  }

  @Patch('tasks/:id/priority')
  @RequirePermissions(PERMISSION_KEYS.TASKS_UPDATE)
  @ApiOperation({
    summary: 'Change task priority',
    description: 'Requires tasks:update and an active membership in the owning project.',
  })
  @ApiSuccessResponse(TaskResponseDto, 'Updated task')
  updatePriority(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateTaskPriorityDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TaskResponseDto> {
    const priority: TaskPriority = input.priority;
    return this.tasks.updatePriority(id, priority, user.id);
  }

  @Delete('tasks/:id')
  @RequirePermissions(PERMISSION_KEYS.TASKS_DELETE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Soft-delete a task',
    description:
      'Allowed for project owners/managers or the task creator, subject to the archived-project rule.',
  })
  @ApiSuccessResponse(undefined, 'Task deleted', HttpStatus.NO_CONTENT)
  softDelete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.tasks.softDelete(id, user.id);
  }
}
