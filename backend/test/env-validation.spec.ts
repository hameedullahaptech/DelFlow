import { validateEnvironment } from '../src/config/env.validation';

const valid = {
  NODE_ENV: 'development',
  APP_NAME: 'DelFlow',
  APP_URL: 'http://localhost:4000',
  FRONTEND_URL: 'http://localhost:3000',
  API_PORT: '4000',
  API_PREFIX: 'api/v1',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/delflow?schema=public',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  REDIS_PASSWORD: '',
  REDIS_DB_CACHE: '0',
  REDIS_DB_QUEUE: '1',
  JWT_ACCESS_SECRET: 'a-very-long-access-secret',
  JWT_REFRESH_SECRET: 'a-very-long-refresh-secret',
  CORS_ORIGINS: 'http://localhost:3000, http://localhost:3001',
  LOG_LEVEL: 'info',
};

const production = {
  ...valid,
  NODE_ENV: 'production',
  SMTP_HOST: 'localhost',
  SMTP_FROM: 'no-reply@example.test',
  STORAGE_DOWNLOAD_TOKEN_SECRET: 'phase2-production-download-token-secret',
};

describe('environment validation', () => {
  it('accepts a complete development configuration and coerces numeric values', () => {
    const result = validateEnvironment({ ...valid });
    expect(result.API_PORT).toBe(4000);
    expect(result.REDIS_DB_CACHE).toBe(0);
    expect(result.CORS_ORIGINS).toEqual(['http://localhost:3000', 'http://localhost:3001']);
  });

  it('rejects a missing database URL', () => {
    const { DATABASE_URL: _removed, ...invalid } = valid;
    expect(() => validateEnvironment(invalid)).toThrow(/DATABASE_URL/);
  });

  it('rejects an invalid log level', () => {
    expect(() => validateEnvironment({ ...valid, LOG_LEVEL: 'trace' })).toThrow(/LOG_LEVEL/);
  });

  it('prevents cache and queue from sharing a Redis logical database', () => {
    expect(() => validateEnvironment({ ...valid, REDIS_DB_QUEUE: '0' })).toThrow(
      /different logical databases/,
    );
  });

  it('rejects placeholder secrets in production', () => {
    expect(() =>
      validateEnvironment({
        ...valid,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'CHANGE_ME-access-secret-with-sufficient-length',
        JWT_REFRESH_SECRET: 'CHANGE_ME-refresh-secret-with-sufficient-length',
      }),
    ).toThrow(/placeholder secrets/);
  });

  it.each([
    ['JWT_ACCESS_TTL_SECONDS', '1200'],
    ['JWT_REFRESH_TTL_SECONDS', '604801'],
    ['BCRYPT_ROUNDS', '11'],
    ['LOGIN_FAILURE_LIMIT', '6'],
    ['LOGIN_LOCKOUT_SECONDS', '600'],
    ['PASSWORD_RESET_TTL_SECONDS', '1200'],
  ])('rejects a production override of %s outside the Phase 1 security policy', (key, value) => {
    expect(() => validateEnvironment({ ...production, [key]: value })).toThrow(
      /authentication settings must match/,
    );
  });

  it('requires a download-token secret in production', () => {
    const { STORAGE_DOWNLOAD_TOKEN_SECRET: _removed, ...invalid } = production;
    expect(() => validateEnvironment(invalid)).toThrow(/STORAGE_DOWNLOAD_TOKEN_SECRET/);
  });

  it('rejects a placeholder download-token secret in production', () => {
    expect(() =>
      validateEnvironment({
        ...production,
        STORAGE_DOWNLOAD_TOKEN_SECRET: 'CHANGE_ME-download-token-secret',
      }),
    ).toThrow(/non-placeholder STORAGE_DOWNLOAD_TOKEN_SECRET/);
  });

  it('requires complete S3 credentials when production uses the S3 driver', () => {
    expect(() =>
      validateEnvironment({
        ...production,
        STORAGE_DRIVER: 's3',
        S3_ENDPOINT: 'https://storage.example.test',
      }),
    ).toThrow(/Production S3 storage requires endpoint, bucket and credentials/);
  });
});
