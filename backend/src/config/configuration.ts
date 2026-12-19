import { APP_VERSION } from '../common/constants/app.constants';
import { BCRYPT_COST } from '../common/constants/password.constants';

export interface AppSettings {
  name: string;
  url: string;
  frontendUrl: string;
  port: number;
  prefix: string;
  environment: string;
  version: string;
}

export interface DatabaseSettings {
  url: string;
  poolSize: number;
}

export interface RedisSettings {
  url?: string;
  host: string;
  port: number;
  password?: string;
  dbCache: number;
  dbQueue: number;
  maxRetriesPerRequest: number;
  connectTimeoutMs: number;
  tls: boolean;
}

export interface QueueSettings {
  concurrency: number;
  retryAttempts: number;
  backoffDelayMs: number;
  healthIntervalMs: number;
}

export interface SmtpSettings {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  from?: string;
}

export interface RateLimitSettings {
  ttlMs: number;
  limit: number;
  /** Non-production only. Production always uses the literal decorator limit. */
  devMultiplier: number;
}

export interface JwtSettings {
  accessSecret: string;
  refreshSecret: string;
  accessTtlSeconds: number;
  refreshTtlSeconds: number;
}

export interface AuthSettings {
  bcryptRounds: number;
  loginFailureLimit: number;
  loginLockoutSeconds: number;
  passwordResetTtlSeconds: number;
  developmentMailInbox: boolean;
  testClockOffsetMs: number;
}

export interface StorageSettings {
  driver: 'local' | 's3';
  localPath: string;
  endpoint?: string;
  bucket?: string;
  region: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  forcePathStyle: boolean;
  signedUrlTtlSeconds: number;
  downloadTokenSecret: string;
  cleanupDelayHours: number;
}

export interface Configuration {
  app: AppSettings;
  database: DatabaseSettings;
  redis: RedisSettings;
  queue: QueueSettings;
  smtp: SmtpSettings;
  rateLimit: RateLimitSettings;
  jwt: JwtSettings;
  auth: AuthSettings;
  storage: StorageSettings;
  corsOrigins: string[];
  trustedProxies: string[];
  logLevel: string;
}

function stringValue(name: string, fallback = ''): string {
  return process.env[name] ?? fallback;
}

function numberValue(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function listValue(name: string): string[] {
  return stringValue(name)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function configuration(): Configuration {
  const redisPassword = stringValue('REDIS_PASSWORD');
  const redisUrl = stringValue('REDIS_URL') || undefined;
  const smtpPort = numberValue('SMTP_PORT', 0);
  const apiPortRaw = process.env['API_PORT'];
  const portRaw = process.env['PORT'];
  const apiPort =
    apiPortRaw !== undefined && apiPortRaw !== '' ? numberValue('API_PORT', 4000) : undefined;
  const platformPort = portRaw !== undefined && portRaw !== '' ? numberValue('PORT', 4000) : undefined;

  return {
    app: {
      name: stringValue('APP_NAME', 'DelFlow'),
      url: stringValue('APP_URL', 'http://localhost:4000'),
      frontendUrl: stringValue('FRONTEND_URL', 'http://localhost:3000'),
      port: apiPort ?? platformPort ?? 4000,
      prefix: stringValue('API_PREFIX', 'api/v1').replace(/^\/+|\/+$/g, ''),
      environment: stringValue('NODE_ENV', 'development'),
      version: APP_VERSION,
    },
    database: {
      url: stringValue('DATABASE_URL'),
      poolSize: numberValue('DB_POOL_SIZE', 10),
    },
    redis: {
      url: redisUrl,
      host: stringValue('REDIS_HOST', 'localhost'),
      port: numberValue('REDIS_PORT', 6379),
      password: redisPassword === '' ? undefined : redisPassword,
      dbCache: numberValue('REDIS_DB_CACHE', 0),
      dbQueue: numberValue('REDIS_DB_QUEUE', 1),
      maxRetriesPerRequest: numberValue('REDIS_MAX_RETRIES_PER_REQUEST', 3),
      connectTimeoutMs: numberValue('REDIS_CONNECT_TIMEOUT_MS', 5000),
      tls:
        stringValue('REDIS_TLS').toLowerCase() === 'true' ||
        (redisUrl?.toLowerCase().startsWith('rediss://') ?? false),
    },
    queue: {
      concurrency: numberValue('QUEUE_CONCURRENCY', 5),
      retryAttempts: numberValue('QUEUE_RETRY_ATTEMPTS', 5),
      backoffDelayMs: numberValue('QUEUE_RETRY_BACKOFF_DELAY_MS', 2000),
      healthIntervalMs: numberValue('WORKER_HEALTH_INTERVAL_MS', 30_000),
    },
    smtp: {
      host: stringValue('SMTP_HOST') || undefined,
      port: smtpPort > 0 ? smtpPort : undefined,
      user: stringValue('SMTP_USER') || undefined,
      password: stringValue('SMTP_PASSWORD') || undefined,
      from: stringValue('SMTP_FROM') || undefined,
    },
    rateLimit: {
      ttlMs: numberValue('RATE_LIMIT_TTL_MS', 60_000),
      limit: numberValue('RATE_LIMIT_LIMIT', 100),
      devMultiplier:
        stringValue('NODE_ENV', 'development') === 'production'
          ? 1
          : Math.max(1, Math.floor(numberValue('RATE_LIMIT_DEV_MULTIPLIER', 1))),
    },
    jwt: {
      accessSecret: stringValue('JWT_ACCESS_SECRET'),
      refreshSecret: stringValue('JWT_REFRESH_SECRET'),
      accessTtlSeconds: numberValue('JWT_ACCESS_TTL_SECONDS', 900),
      refreshTtlSeconds: numberValue('JWT_REFRESH_TTL_SECONDS', 604_800),
    },
    auth: {
      bcryptRounds: numberValue('BCRYPT_ROUNDS', BCRYPT_COST),
      loginFailureLimit: numberValue('LOGIN_FAILURE_LIMIT', 5),
      loginLockoutSeconds: numberValue('LOGIN_LOCKOUT_SECONDS', 900),
      passwordResetTtlSeconds: numberValue('PASSWORD_RESET_TTL_SECONDS', 900),
      developmentMailInbox: stringValue('ENABLE_DEV_MAIL_INBOX').toLowerCase() === 'true',
      testClockOffsetMs: numberValue('AUTH_TEST_CLOCK_OFFSET_MS', 0),
    },
    storage: {
      driver: stringValue('STORAGE_DRIVER', 'local') === 's3' ? 's3' : 'local',
      localPath: stringValue('STORAGE_LOCAL_PATH', './storage/uploads'),
      endpoint: stringValue('S3_ENDPOINT') || undefined,
      bucket: stringValue('S3_BUCKET') || undefined,
      region: stringValue('S3_REGION', 'us-east-1'),
      accessKeyId: stringValue('S3_ACCESS_KEY_ID') || undefined,
      secretAccessKey: stringValue('S3_SECRET_ACCESS_KEY') || undefined,
      forcePathStyle: stringValue('S3_FORCE_PATH_STYLE').toLowerCase() === 'true',
      signedUrlTtlSeconds: numberValue('STORAGE_SIGNED_URL_TTL_SECONDS', 300),
      downloadTokenSecret: stringValue('STORAGE_DOWNLOAD_TOKEN_SECRET'),
      cleanupDelayHours: numberValue('ATTACHMENT_CLEANUP_DELAY_HOURS', 24),
    },
    corsOrigins: stringValue('CORS_ORIGINS', 'http://localhost:3000')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    trustedProxies: listValue('TRUSTED_PROXIES'),
    logLevel: stringValue('LOG_LEVEL', 'info'),
  };
}
