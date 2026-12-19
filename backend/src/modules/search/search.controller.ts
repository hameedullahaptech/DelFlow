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
import { SearchQueryDto, SearchResponseDto } from './dto/search.dto';
import { SearchService } from './search.service';

@ApiTags('Search')
@ApiBearerAuth('access-token')
@ApiExtraModels(SearchResponseDto)
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiForbiddenResponse({ description: 'The search permission is required' })
@ApiBadRequestResponse({ description: 'Search query or filters are invalid' })
@ApiNotFoundResponse({ description: 'The project was not found' })
@Controller()
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get('search')
  @RequirePermissions(PERMISSION_KEYS.SEARCH_READ)
  @ApiOperation({
    summary: 'Global full-text search',
    description:
      'Grouped, bounded results from projects, tasks and comments that the user can access.',
  })
  @ApiSuccessResponse(SearchResponseDto, 'Grouped search results')
  search(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: SearchQueryDto,
  ): Promise<SearchResponseDto> {
    return this.searchService.search(user.id, query, {});
  }

  @Get('projects/:projectId/search')
  @RequirePermissions(PERMISSION_KEYS.SEARCH_READ)
  @ApiOperation({
    summary: 'Search within one project',
    description: 'Pre-filtered to a single project for the in-project task filter bar.',
  })
  @ApiSuccessResponse(SearchResponseDto, 'Project-scoped search results')
  searchProject(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: SearchQueryDto,
  ): Promise<SearchResponseDto> {
    return this.searchService.search(user.id, query, { projectId });
  }

  @Get('projects/:projectId/tasks/search')
  @RequirePermissions(PERMISSION_KEYS.SEARCH_READ)
  @ApiOperation({
    summary: 'Search tasks within one project',
    description: 'Restricted to tasks for the Kanban quick-filter input.',
  })
  @ApiSuccessResponse(SearchResponseDto, 'Project task search results')
  searchTasks(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: SearchQueryDto,
  ): Promise<SearchResponseDto> {
    return this.searchService.search(user.id, query, { projectId, tasksOnly: true });
  }
}
