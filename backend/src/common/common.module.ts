import { Global, Module } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { AuthAuditService } from './services/auth-audit.service';
import { Phase2AuditService } from './services/phase2-audit.service';
import { AllExceptionsFilter } from './filters/all-exceptions.filter';
import { RequestIdMiddleware } from './middleware/request-id.middleware';
import { CorrelationContextService } from './services/correlation-context.service';
import { TokenService } from './services/token.service';
import { ClockService } from './services/clock.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { RateLimitGuard } from './guards/rate-limit.guard';
import { JsonLoggerService, type JsonLoggerOptions } from './utils/json-logger.service';

@Global()
@Module({
  providers: [
    CorrelationContextService,
    ClockService,
    TokenService,
    AuthAuditService,
    Phase2AuditService,
    JwtAuthGuard,
    PermissionsGuard,
    RateLimitGuard,
    RequestIdMiddleware,
    AllExceptionsFilter,
    {
      provide: JsonLoggerService,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): JsonLoggerService => {
        const options: JsonLoggerOptions = {
          service: config.isProduction ? 'delflow-api' : 'delflow-api-dev',
          logLevel: config.logLevel,
          isProduction: config.isProduction,
        };
        return new JsonLoggerService(options);
      },
    },
  ],
  exports: [
    CorrelationContextService,
    ClockService,
    TokenService,
    AuthAuditService,
    Phase2AuditService,
    JwtAuthGuard,
    PermissionsGuard,
    RateLimitGuard,
    RequestIdMiddleware,
    AllExceptionsFilter,
    JsonLoggerService,
  ],
})
export class CommonModule {}
