import { BadRequestException, Controller, Get, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApplication } from '../src/app.setup';
import { Public } from '../src/common/decorators/public.decorator';
import { AppConfigService } from '../src/config/app-config.service';
import { PrismaService } from '../src/database/prisma/prisma.service';
import { RedisService } from '../src/modules/redis/redis.service';
import { QueueConnectionService } from '../src/modules/redis/queue-connection.service';

@Public()
@Controller('errors')
class TestErrorController {
  @Get('bad-request')
  badRequest(): never {
    throw new BadRequestException('Validation failed');
  }

  @Get('unexpected')
  unexpected(): never {
    throw new Error('internal secret-password=abc123');
  }
}

describe('Phase 0 application', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const healthy = { status: 'up', responseTimeMs: 1 } as const;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestErrorController],
    })
      .overrideProvider(PrismaService)
      .useValue({ checkHealth: async () => healthy })
      .overrideProvider(RedisService)
      .useValue({
        checkHealth: async () => healthy,
        incrementWithExpiry: async () => 1,
      })
      .overrideProvider(QueueConnectionService)
      .useValue({ checkHealth: async () => healthy })
      .compile();

    app = moduleRef.createNestApplication();
    configureApplication(app);
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('boots with validated centralized configuration', () => {
    const config = app.get(AppConfigService);
    expect(config.app.prefix).toBe('api/v1');
    expect(config.redis.dbCache).toBe(0);
    expect(config.redis.dbQueue).toBe(1);
  });

  it('serves a versioned health endpoint with dependency status and security headers', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(200);

    expect(response.body.data).toMatchObject({
      status: 'ok',
      appName: 'DelFlow',
      version: '0.1.0',
    });
    expect(response.body.data.checks).toHaveProperty('database.status', 'up');
    expect(response.body.data.checks).toHaveProperty('redis.status', 'up');
    expect(response.body.data.checks).toHaveProperty('queue.status', 'up');
    expect(response.body.requestId).toBeDefined();
    expect(response.headers['x-request-id']).toBeDefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });

  it('propagates a supplied correlation ID', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('x-request-id', 'client-request-42')
      .expect(200);
    expect(response.headers['x-request-id']).toBe('client-request-42');
    expect(response.body.requestId).toBe('client-request-42');
  });

  it('returns the global error format for typed and unexpected exceptions', async () => {
    const badRequest = await request(app.getHttpServer())
      .get('/api/v1/errors/bad-request')
      .expect(400);
    expect(badRequest.body).toMatchObject({
      statusCode: 400,
      message: 'Validation failed',
      error: 'Bad Request',
      path: '/api/v1/errors/bad-request',
    });
    expect(new Date(badRequest.body.timestamp).toISOString()).toBe(badRequest.body.timestamp);

    const serverError = await request(app.getHttpServer())
      .get('/api/v1/errors/unexpected')
      .expect(500);
    expect(serverError.body.message).toBe('Internal server error');
    expect(JSON.stringify(serverError.body)).not.toContain('secret-password');
    expect(serverError.body).not.toHaveProperty('stack');
  });

  it('wraps successful responses in the global envelope', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(response.body).toMatchObject({
      statusCode: 200,
      data: expect.any(Object),
      requestId: expect.any(String),
      timestamp: expect.any(String),
    });
  });
});
