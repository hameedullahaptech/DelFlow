import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApplication } from './app.setup';
import { AppConfigService } from './config/app-config.service';
import { JsonLoggerService } from './common/utils/json-logger.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const logger = app.get(JsonLoggerService);
  app.useLogger(logger);

  const config = app.get(AppConfigService);
  const swaggerEnabled = !config.isProduction;
  configureApplication(app, { swagger: swaggerEnabled, enableShutdownHooks: true });

  await app.listen(config.app.port, '0.0.0.0');
  logger.log(
    `${config.app.name} API listening on port ${config.app.port} at /${config.app.prefix}${
      swaggerEnabled ? ' (docs: /api/docs)' : ''
    }`,
    'Bootstrap',
  );
}

bootstrap().catch((error: unknown) => {
  process.stderr.write(
    `${JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'fatal',
      service: 'delflow-api',
      message: 'Application bootstrap failed',
      error: error instanceof Error ? error.message : 'Unknown error',
    })}\n`,
  );
  process.exit(1);
});
