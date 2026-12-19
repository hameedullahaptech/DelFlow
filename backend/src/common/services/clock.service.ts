import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';

/**
 * Test-controllable wall clock. The offset is ignored in production so a
 * misconfigured environment can never shift security timestamps there.
 */
@Injectable()
export class ClockService {
  constructor(private readonly config: AppConfigService) {}

  now(): number {
    const offset = this.config.isProduction ? 0 : this.config.auth.testClockOffsetMs;
    return Date.now() + offset;
  }

  date(): Date {
    return new Date(this.now());
  }
}
