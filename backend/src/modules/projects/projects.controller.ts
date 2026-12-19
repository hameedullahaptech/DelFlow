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
  ApiConflictResponse,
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
import {
  AddProjectMemberDto,
  ListProjectsDto,
  PaginationMetaDto,
  ProjectListResponseDto,
  ProjectMemberResponseDto,
  ProjectResponseDto,
  UpdateProjectDto,
  UpdateProjectMemberRoleDto,
  CreateProjectDto,
} from './dto/project.dto';
import { ProjectsService } from './projects.service';

@ApiTags('Projects')
@ApiBearerAuth('access-token')
@ApiExtraModels(
  PaginationMetaDto,
  ProjectResponseDto,
  ProjectListResponseDto,
  ProjectMemberResponseDto,
)
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiForbiddenResponse({ description: 'Insufficient global or project permissions' })
@ApiNotFoundResponse({ description: 'Project or member not found' })
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_READ)
  @ApiOperation({
    summary: 'List projects the current user belongs to',
    description: 'Results are strictly scoped to active project memberships.',
  })
  @ApiSuccessResponse(ProjectListResponseDto, 'Paginated projects')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListProjectsDto,
  ): Promise<ProjectListResponseDto> {
    return this.projects.list(user.id, query);
  }

  @Post()
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_CREATE)
  @ApiOperation({
    summary: 'Create a project',
    description: 'The creator is automatically added as an owner.',
  })
  @ApiBadRequestResponse({ description: 'Invalid project payload' })
  @ApiSuccessResponse(ProjectResponseDto, 'Created project', HttpStatus.CREATED)
  create(
    @Body() input: CreateProjectDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProjectResponseDto> {
    return this.projects.create(input, user.id);
  }

  @Get(':id')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_READ)
  @ApiOperation({
    summary: 'Get project detail',
    description: 'Returns a project only to an active member of that project.',
  })
  @ApiSuccessResponse(ProjectResponseDto, 'Project detail')
  findById(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProjectResponseDto> {
    return this.projects.findById(id, user.id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_UPDATE)
  @ApiOperation({
    summary: 'Update a project or change its status',
    description: 'Owners and managers may write; archived projects are owner-only.',
  })
  @ApiBadRequestResponse({ description: 'Invalid project payload' })
  @ApiSuccessResponse(ProjectResponseDto, 'Updated project')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateProjectDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProjectResponseDto> {
    return this.projects.update(id, input, user.id);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_DELETE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Soft-delete a project',
    description: 'Owners and managers may delete; tasks and related records are soft-deleted.',
  })
  @ApiSuccessResponse(undefined, 'Project deleted', HttpStatus.NO_CONTENT)
  softDelete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.projects.softDelete(id, user.id);
  }

  @Get(':id/members')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_READ)
  @ApiOperation({
    summary: 'List project members',
    description: 'Lists members visible to any active member of the project.',
  })
  @ApiSuccessResponse([ProjectMemberResponseDto], 'Project members')
  listMembers(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProjectMemberResponseDto[]> {
    return this.projects.listMembers(id, user.id);
  }

  @Post(':id/members')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_UPDATE)
  @ApiOperation({
    summary: 'Add a project member',
    description: 'Managers may add contributors and viewers; only owners may add managers/owners.',
  })
  @ApiConflictResponse({ description: 'User is already a member' })
  @ApiSuccessResponse(ProjectMemberResponseDto, 'Added member', HttpStatus.CREATED)
  addMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: AddProjectMemberDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProjectMemberResponseDto> {
    return this.projects.addMember(id, input, user.id);
  }

  @Patch(':id/members/:userId')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_UPDATE)
  @ApiOperation({
    summary: "Change a member's project role (owners only)",
    description: 'Owner-only operation; the final owner cannot be demoted.',
  })
  @ApiSuccessResponse(ProjectMemberResponseDto, 'Updated member')
  changeMemberRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() input: UpdateProjectMemberRoleDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProjectMemberResponseDto> {
    return this.projects.changeMemberRole(id, userId, input.role, user.id);
  }

  @Delete(':id/members/:userId')
  @RequirePermissions(PERMISSION_KEYS.PROJECTS_UPDATE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remove a project member',
    description: 'A project must always retain at least one owner.',
  })
  @ApiSuccessResponse(undefined, 'Member removed', HttpStatus.NO_CONTENT)
  removeMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.projects.removeMember(id, userId, user.id);
  }
}
