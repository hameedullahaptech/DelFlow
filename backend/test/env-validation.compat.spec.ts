import 'reflect-metadata';
import { validateEnvironment } from '../src/config/env.validation';
import { configuration } from '../src/config/configuration';

const base = (): Record<string, string> => ({
  NODE_ENV: 'test',
  APP_NAME: 'DelFlow',
  APP_URL: 'http://localhost:4000',
  FRONTEND_URL: 'http://localhost:3000',
  API_PORT: '4000',
  API_PREFIX: 'api/v1',
  DATABASE_URL: 'postgresql://test:test@localhost:5432/delflow_test?schema=public',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  REDIS_DB_CACHE: '0',
  REDIS_DB_QUEUE: '1',
  REDIS_MAX_RETRIES_PER_REQUEST: '3',
  REDIS_CONNECT_TIMEOUT_MS: '5000',
  QUEUE_CONCURRENCY: '5',
  QUEUE_RETRY_ATTEMPTS: '5',
  QUEUE_RETRY_BACKOFF_DELAY_MS: '2000',
  WORKER_HEALTH_INTERVAL_MS: '30000',
  SMTP_PORT: '587',
  RATE_LIMIT_TTL_MS: '60000',
  RATE_LIMIT_LIMIT: '100',
  RATE_LIMIT_DEV_MULTIPLIER: '1',
  JWT_ACCESS_SECRET: 'test-access-secret-with-sufficient-length',
  JWT_REFRESH_SECRET: 'test-refresh-secret-with-sufficient-length',
  JWT_ACCESS_TTL_SECONDS: '900',
  JWT_REFRESH_TTL_SECONDS: '604800',
  BCRYPT_ROUNDS: '12',
  LOGIN_FAILURE_LIMIT: '5',
  LOGIN_LOCKOUT_SECONDS: '900',
  PASSWORD_RESET_TTL_SECONDS: '900',
  AUTH_TEST_CLOCK_OFFSET_MS: '0',
  STORAGE_DRIVER: 'local',
  STORAGE_LOCAL_PATH: './test-storage/uploads',
  STORAGE_DOWNLOAD_TOKEN_SECRET: 'test-download-token-secret-with-length',
  STORAGE_SIGNED_URL_TTL_SECONDS: '300',
  ATTACHMENT_CLEANUP_DELAY_HOURS: '24',
  S3_REGION: 'us-east-1',
  S3_FORCE_PATH_STYLE: 'false',
  CORS_ORIGINS: 'http://localhost:3000',
  LOG_LEVEL: 'debug',
  DB_POOL_SIZE: '10',
  ENABLE_DEV_MAIL_INBOX: 'false',
});

describe('env validation port/redis compatibility', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('accepts API_PORT when PORT is absent (existing behavior)', () => {
    expect(() => validateEnvironment(base())).not.toThrow();
  });

  it('accepts PORT when API_PORT is absent (platform compatibility)', () => {
    const env = base();
    delete env.API_PORT;
    env.PORT = '8080';
    expect(() => validateEnvironment(env)).not.toThrow();
  });

  it('rejects when neither API_PORT nor PORT is provided', () => {
    const env = base();
    delete env.API_PORT;
    expect(() => validateEnvironment(env)).toThrow(/API_PORT or PORT/);
  });

  it('prefers API_PORT over PORT in configuration', () => {
    process.env = { ...originalEnv, ...base(), API_PORT: '4001', PORT: '8080' };
    expect(configuration().app.port).toBe(4001);
  });

  it('falls back to PORT when API_PORT is unset in configuration', () => {
    const env = { ...base(), PORT: '8080' };
    delete (env as Record<string, string | undefined>).API_PORT;
    process.env = { ...originalEnv, ...env };
    delete process.env.API_PORT;
    expect(configuration().app.port).toBe(8080);
  });

  it('accepts REDIS_URL and REDIS_TLS for managed Redis', () => {
    const env = base();
    env.REDIS_URL = 'rediss://:token@example.upstash.io:6379';
    env.REDIS_TLS = 'true';
    expect(() => validateEnvironment(env)).not.toThrow();
  });

  it('rejects invalid REDIS_URL scheme', () => {
    const env = base();
    env.REDIS_URL = 'http://example.com';
    expect(() => validateEnvironment(env)).toThrow();
  });

  it('configuration enables TLS from rediss:// URL', () => {
    process.env = { ...originalEnv, ...base(), REDIS_URL: 'rediss://:token@example.upstash.io:6379' };
    delete process.env.REDIS_TLS;
    const config = configuration();
    expect(config.redis.url).toBe('rediss://:token@example.upstash.io:6379');
    expect(config.redis.tls).toBe(true);
  });

  it('configuration enables TLS from REDIS_TLS=true', () => {
    process.env = { ...originalEnv, ...base(), REDIS_TLS: 'true' };
    const config = configuration();
    expect(config.redis.tls).toBe(true);
  });

  it('preserves host/port/password config when REDIS_URL is absent', () => {
    process.env = { ...originalEnv, ...base(), REDIS_HOST: 'redis.internal', REDIS_PORT: '6380', REDIS_PASSWORD: 'secret' };
    const config = configuration();
    expect(config.redis.url).toBeUndefined();
    expect(config.redis.host).toBe('redis.internal');
    expect(config.redis.port).toBe(6380);
    expect(config.redis.password).toBe('secret');
    expect(config.redis.tls).toBe(false);
  });
});
