import { Controller, Get, NotFoundException, Query } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AppConfigService } from '../../config/app-config.service';
import { ApiSuccessResponse } from '../../common/decorators/api-success-response.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { DevelopmentMailQueryDto, DevelopmentMailResponseDto } from './dto/development-mail.dto';
import { EmailService } from './email.service';
import type { DevelopmentMailMessage } from './mail-adapter.interface';

@ApiTags('Development email')
@Controller('email/dev-messages')
export class EmailController {
  constructor(
    private readonly email: EmailService,
    private readonly config: AppConfigService,
  ) {}

  @Get('latest')
  @Public()
  @ApiOperation({
    summary: 'Return the latest simulated development email (never available in production)',
  })
  @ApiNotFoundResponse({ description: 'Development inbox disabled or no message captured' })
  @ApiSuccessResponse(DevelopmentMailResponseDto, 'Captured development email')
  @RateLimit(5, 60)
  async latest(@Query() query: DevelopmentMailQueryDto): Promise<DevelopmentMailMessage> {
    if (this.config.isProduction || !this.config.auth.developmentMailInbox) {
      throw new NotFoundException();
    }
    const message = await this.email.latestDevelopmentMessage(query.email);
    if (!message) throw new NotFoundException('No development email was captured');
    return message;
  }
}
