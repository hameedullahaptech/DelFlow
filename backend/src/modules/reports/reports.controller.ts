import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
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
import { SkipResponseWrap } from '../../common/decorators/skip-response-wrap.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PERMISSION_KEYS } from '../permissions/permission.catalog';
import {
  CreateReportExportDto,
  ReportExportResponseDto,
  ReportSummaryDto,
  ReportSummaryQueryDto,
} from './dto/reports.dto';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@ApiBearerAuth('access-token')
@ApiExtraModels(ReportSummaryDto, ReportExportResponseDto)
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiForbiddenResponse({ description: 'Project membership or report permission is required' })
@ApiBadRequestResponse({ description: 'Query, filters or export request is invalid' })
@ApiNotFoundResponse({ description: 'Project or report export was not found' })
@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('projects/:projectId/reports/summary')
  @RequirePermissions(PERMISSION_KEYS.REPORTS_READ)
  @ApiOperation({
    summary: 'Get project report summary metrics',
    description:
      'Metrics are derived from real tasks and durable audit history; unavailable history is reported rather than fabricated.',
  })
  @ApiSuccessResponse(ReportSummaryDto, 'Project report summary')
  summary(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReportSummaryQueryDto,
  ): Promise<ReportSummaryDto> {
    return this.reports.summary(projectId, user.id, query);
  }

  @Post('projects/:projectId/reports/export')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermissions(PERMISSION_KEYS.REPORTS_EXPORT)
  @ApiOperation({
    summary: 'Queue a CSV or PDF project report export',
    description:
      'Exports are always queued on the reports BullMQ queue. Duplicate active requests return the existing job.',
  })
  @ApiSuccessResponse(ReportExportResponseDto, 'Report export queued', HttpStatus.ACCEPTED)
  createExport(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() body: CreateReportExportDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ReportExportResponseDto> {
    return this.reports.createExport(projectId, user.id, body);
  }

  @Get('reports/exports/:jobId')
  @RequirePermissions(PERMISSION_KEYS.REPORTS_READ)
  @ApiOperation({
    summary: 'Poll a report export job',
    description: 'Only the requesting user can read the status or result metadata.',
  })
  @ApiSuccessResponse(ReportExportResponseDto, 'Report export status')
  status(
    @Param('jobId', ParseUUIDPipe) jobId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ReportExportResponseDto> {
    return this.reports.getExport(jobId, user.id);
  }

  @Get('reports/exports/:jobId/download')
  @SkipResponseWrap()
  @RequirePermissions(PERMISSION_KEYS.REPORTS_READ)
  @ApiOperation({
    summary: 'Download a completed report export',
    description:
      'Requester-only binary delivery through the backend; storage keys are never returned in JSON.',
  })
  async download(
    @Param('jobId', ParseUUIDPipe) jobId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() response: Response,
  ): Promise<void> {
    await this.reports.downloadExport(jobId, user.id, response);
  }
}
