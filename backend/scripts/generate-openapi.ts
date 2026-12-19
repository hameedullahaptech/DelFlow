import '../test/setup-env';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { format } from 'prettier';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { configureApplication, createSwaggerDocument } from '../src/app.setup';
import { AppConfigService } from '../src/config/app-config.service';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { RedisService } from '../src/modules/redis/redis.service';
import { QueueConnectionService } from '../src/modules/redis/queue-connection.service';

async function main(): Promise<void> {
  const healthy = { status: 'up', responseTimeMs: 1 } as const;
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({ checkHealth: async () => healthy })
    .overrideProvider(RedisService)
    .useValue({ checkHealth: async () => healthy })
    .overrideProvider(QueueConnectionService)
    .useValue({ checkHealth: async () => healthy })
    .compile();

  const app = moduleRef.createNestApplication();
  configureApplication(app);
  const document = createSwaggerDocument(app, app.get(AppConfigService));
  const output = resolve(
    process.cwd(),
    process.env.OPENAPI_OUTPUT ?? '../docs/api/phase-1-openapi.json',
  );
  mkdirSync(resolve(output, '..'), { recursive: true });
  const formatted = await format(`${JSON.stringify(document, null, 2)}\n`, {
    filepath: output,
  });
  writeFileSync(output, formatted, 'utf8');
  await app.close();
  console.log(`Generated OpenAPI document: ${output}`);
}

main().catch((error: unknown) => {
  console.error('OpenAPI generation failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
