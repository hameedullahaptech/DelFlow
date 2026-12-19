import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../common/decorators/api-success-response.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { SkipResponseWrap } from '../../common/decorators/skip-response-wrap.decorator';
import { HealthResponseDto } from './dto/health-response.dto';
import { HealthService } from './health.service';
import type { HealthReport } from '../../health/health.types';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: 'Report API health and dependency connectivity' })
  @ApiSuccessResponse(HealthResponseDto, 'Application health report')
  getHealth(): Promise<HealthReport> {
    return this.healthService.getReport();
  }

  @Get('ready')
  @Public()
  @SkipResponseWrap()
  @ApiOperation({ summary: 'Readiness probe; returns 503 when a required dependency is down' })
  @ApiSuccessResponse(HealthResponseDto, 'Application readiness report')
  async getReadiness(): Promise<HealthReport> {
    const report = await this.healthService.getReport();
    if (report.status !== 'ok') {
      throw new ServiceUnavailableException('DelFlow is not ready');
    }
    return report;
  }
}
