import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppConfigService } from '../config/app-config.service';
import { JsonLoggerService } from '../common/utils/json-logger.service';
import { WorkerModule } from './worker.module';
import { WorkerMonitorService } from './worker-monitor.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, { bufferLogs: true });
  const logger = app.get(JsonLoggerService);
  app.useLogger(logger);

  const config = app.get(AppConfigService);
  const monitor = app.get(WorkerMonitorService);
  monitor.start();
  logger.log(`Worker process started in ${config.app.environment} mode`, 'WorkerBootstrap');

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.log(`Received ${signal}; shutting down worker`, 'WorkerBootstrap');
    await monitor.stop();
    await app.close();
    process.exit(0);
  };

  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

bootstrap().catch((error: unknown) => {
  process.stderr.write(
    `${JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'fatal',
      service: 'delflow-worker',
      message: 'Worker bootstrap failed',
      error: error instanceof Error ? error.message : 'Unknown error',
    })}\n`,
  );
  process.exit(1);
});
