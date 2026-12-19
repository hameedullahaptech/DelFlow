import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExtraModels,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../common/decorators/api-success-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import {
  DashboardChartsDto,
  DashboardStatsDto,
  DashboardSummaryDto,
  RecentProjectDto,
  RecentTaskDto,
} from './dto/dashboard.dto';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@ApiBearerAuth('access-token')
@ApiExtraModels(
  DashboardSummaryDto,
  DashboardStatsDto,
  DashboardChartsDto,
  RecentProjectDto,
  RecentTaskDto,
)
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('summary')
  @ApiOperation({
    summary: 'Get the current user dashboard summary',
    description: 'Aggregates only active memberships and non-deleted tasks; cached for 60 seconds.',
  })
  @ApiSuccessResponse(DashboardSummaryDto, 'Dashboard summary')
  summary(@CurrentUser() user: AuthenticatedUser): Promise<DashboardSummaryDto> {
    return this.dashboard.summary(user.id);
  }
}
