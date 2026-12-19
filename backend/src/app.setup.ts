import type { INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import helmet from 'helmet';
import { API_DOCS_PATH } from './common/constants/app.constants';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { ResponseWrapInterceptor } from './common/interceptors/response-wrap.interceptor';
import { SensitiveOutputInterceptor } from './common/interceptors/sensitive-output.interceptor';
import { createValidationPipe } from './common/pipes/validation.pipe';
import { CorrelationContextService } from './common/services/correlation-context.service';
import { AppConfigService } from './config/app-config.service';

export interface SetupOptions {
  swagger?: boolean;
  enableShutdownHooks?: boolean;
}

export function configureApplication(app: INestApplication, options: SetupOptions = {}): void {
  const config = app.get(AppConfigService);

  // Forwarded client IP headers are honoured only from an explicit allow-list.
  app
    .getHttpAdapter()
    .getInstance()
    .set('trust proxy', config.trustedProxies.length > 0 ? config.trustedProxies : false);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          // Swagger UI needs inline assets in development only. Production does
          // not mount Swagger, so the stricter policy is safe there.
          scriptSrc: config.isProduction ? ["'self'"] : ["'self'", "'unsafe-inline'"],
          styleSrc: config.isProduction ? ["'self'"] : ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      referrerPolicy: { policy: 'no-referrer' },
      frameguard: { action: 'deny' },
      hsts: config.isProduction ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    }),
  );

  app.enableCors({
    origin: config.corsOrigins,
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id'],
    exposedHeaders: ['x-request-id'],
    maxAge: 86_400,
  });

  const requestIdMiddleware = app.get(RequestIdMiddleware);
  app.use((req: Request, res: Response, next: NextFunction) =>
    requestIdMiddleware.use(req, res, next),
  );

  app.setGlobalPrefix(config.app.prefix);
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(app.get(AllExceptionsFilter));
  app.useGlobalInterceptors(
    new ResponseWrapInterceptor(app.get(Reflector), app.get(CorrelationContextService)),
    // Registered after response wrapping: the sanitizer sees raw handler data first.
    new SensitiveOutputInterceptor(),
  );

  if (options.enableShutdownHooks) app.enableShutdownHooks();
  if (options.swagger) setupSwagger(app, config);
}

export function createSwaggerDocument(
  app: INestApplication,
  config: AppConfigService,
): OpenAPIObject {
  const configDocument = new DocumentBuilder()
    .setTitle(`${config.app.name} API`)
    .setDescription(
      'DelFlow API: authentication, users, roles, projects, tasks, comments, attachments, activity, dashboard, reports, search and settings.',
    )
    .setVersion(config.app.version)
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'access-token')
    .setExternalDoc('Health check', `/${config.app.prefix}/health`)
    .build();
  return SwaggerModule.createDocument(app, configDocument);
}

function setupSwagger(app: INestApplication, config: AppConfigService): void {
  const document = createSwaggerDocument(app, config);
  SwaggerModule.setup(API_DOCS_PATH, app, document, {
    swaggerOptions: { persistAuthorization: true },
  });
}
