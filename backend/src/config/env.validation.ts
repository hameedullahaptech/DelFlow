import { Transform, Type, plainToInstance, type TransformFnParams } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

const LOG_LEVELS = ['error', 'warn', 'info', 'debug'] as const;
const NODE_ENVIRONMENTS = ['development', 'production', 'test'] as const;

function splitOrigins({ value }: TransformFnParams): unknown {
  if (typeof value !== 'string') return value;
  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export class EnvironmentVariables {
  @IsIn(NODE_ENVIRONMENTS)
  NODE_ENV!: (typeof NODE_ENVIRONMENTS)[number];

  @IsString()
  @IsNotEmpty()
  APP_NAME!: string;

  @IsUrl({ require_tld: false })
  APP_URL!: string;

  @IsUrl({ require_tld: false })
  FRONTEND_URL!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  API_PORT?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT?: number;

  @IsString()
  @Matches(/^[a-zA-Z0-9][a-zA-Z0-9/_-]*$/)
  API_PREFIX!: string;

  @IsString()
  @Matches(/^postgres(ql)?:\/\//)
  DATABASE_URL!: string;

  @IsOptional()
  @IsString()
  @Matches(/^rediss?:\/\//)
  REDIS_URL?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  REDIS_TLS?: string;

  @IsString()
  @IsNotEmpty()
  REDIS_HOST!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  REDIS_PORT!: number;

  @IsOptional()
  @IsString()
  REDIS_PASSWORD?: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(15)
  REDIS_DB_CACHE!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(15)
  REDIS_DB_QUEUE!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  REDIS_MAX_RETRIES_PER_REQUEST?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  REDIS_CONNECT_TIMEOUT_MS?: number;

  @IsString()
  @MinLength(16)
  JWT_ACCESS_SECRET!: string;

  @IsString()
  @MinLength(16)
  JWT_REFRESH_SECRET!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(60)
  @Max(86_400)
  JWT_ACCESS_TTL_SECONDS?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(3600)
  @Max(2_592_000)
  JWT_REFRESH_TTL_SECONDS?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(4)
  @Max(16)
  BCRYPT_ROUNDS?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  LOGIN_FAILURE_LIMIT?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(60)
  @Max(86_400)
  LOGIN_LOCKOUT_SECONDS?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(60)
  @Max(86_400)
  PASSWORD_RESET_TTL_SECONDS?: number;

  @IsOptional()
  @IsIn(['true', 'false'])
  ENABLE_DEV_MAIL_INBOX?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2_592_000_000)
  AUTH_TEST_CLOCK_OFFSET_MS?: number;

  @IsOptional()
  @IsString()
  SMTP_HOST?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65535)
  SMTP_PORT?: number;

  @IsOptional()
  @IsString()
  SMTP_USER?: string;

  @IsOptional()
  @IsString()
  SMTP_PASSWORD?: string;

  @IsOptional()
  @IsString()
  SMTP_FROM?: string;

  @IsOptional()
  @IsIn(['local', 's3'])
  STORAGE_DRIVER?: string;

  @IsOptional()
  @IsString()
  STORAGE_LOCAL_PATH?: string;

  @IsOptional()
  @IsString()
  STORAGE_DOWNLOAD_TOKEN_SECRET?: string;

  @IsOptional()
  @IsUrl({ require_tld: false })
  S3_ENDPOINT?: string;

  @IsOptional()
  @IsString()
  S3_BUCKET?: string;

  @IsOptional()
  @IsString()
  S3_REGION?: string;

  @IsOptional()
  @IsString()
  S3_ACCESS_KEY_ID?: string;

  @IsOptional()
  @IsString()
  S3_SECRET_ACCESS_KEY?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  S3_FORCE_PATH_STYLE?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(30)
  @Max(3600)
  STORAGE_SIGNED_URL_TTL_SECONDS?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(720)
  ATTACHMENT_CLEANUP_DELAY_HOURS?: number;

  @Transform(splitOrigins)
  @IsArray()
  @ArrayNotEmpty()
  @IsUrl({ require_tld: false }, { each: true })
  CORS_ORIGINS!: string[];

  @IsIn(LOG_LEVELS)
  LOG_LEVEL!: (typeof LOG_LEVELS)[number];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  QUEUE_CONCURRENCY?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  QUEUE_RETRY_ATTEMPTS?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  QUEUE_RETRY_BACKOFF_DELAY_MS?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1000)
  WORKER_HEALTH_INTERVAL_MS?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1000)
  RATE_LIMIT_TTL_MS?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  RATE_LIMIT_LIMIT?: number;

  @IsOptional()
  @Transform(splitOrigins)
  @IsArray()
  @IsString({ each: true })
  @Matches(/^(?:\d{1,3}(?:\.\d{1,3}){3}(?:\/\d{1,2})?|[0-9a-fA-F:.]+(?:\/\d{1,3})?)$/, {
    each: true,
  })
  TRUSTED_PROXIES?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  DB_POOL_SIZE?: number;
}

export function validateEnvironment(config: Record<string, unknown>): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: false,
    exposeDefaultValues: false,
  });

  const errors = validateSync(validated, {
    skipMissingProperties: false,
    forbidUnknownValues: true,
    stopAtFirstError: false,
  });

  if (errors.length > 0) {
    const details = errors
      .map((error) => `${error.property}: ${Object.values(error.constraints ?? {}).join(', ')}`)
      .join('; ');
    // Error messages contain property names and constraint text only, never values.
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  if (validated.NODE_ENV === 'production') {
    if (
      validated.JWT_ACCESS_SECRET.includes('CHANGE_ME') ||
      validated.JWT_REFRESH_SECRET.includes('CHANGE_ME') ||
      validated.DATABASE_URL.includes('CHANGE_ME')
    ) {
      throw new Error(
        'Production environment contains placeholder secrets or database credentials',
      );
    }
  }

  if (validated.NODE_ENV === 'production') {
    if (!validated.SMTP_HOST || !validated.SMTP_FROM) {
      throw new Error('Production environment requires SMTP_HOST and SMTP_FROM');
    }
    if (validated.ENABLE_DEV_MAIL_INBOX === 'true') {
      throw new Error('Development mail inbox cannot be enabled in production');
    }
    if (
      !validated.STORAGE_DOWNLOAD_TOKEN_SECRET ||
      validated.STORAGE_DOWNLOAD_TOKEN_SECRET.includes('CHANGE_ME')
    ) {
      throw new Error(
        'Production environment requires a non-placeholder STORAGE_DOWNLOAD_TOKEN_SECRET',
      );
    }
    if (
      validated.STORAGE_DRIVER === 's3' &&
      (!validated.S3_ENDPOINT ||
        !validated.S3_BUCKET ||
        !validated.S3_ACCESS_KEY_ID ||
        !validated.S3_SECRET_ACCESS_KEY)
    ) {
      throw new Error('Production S3 storage requires endpoint, bucket and credentials');
    }
    if (
      (validated.JWT_ACCESS_TTL_SECONDS !== undefined &&
        validated.JWT_ACCESS_TTL_SECONDS !== 900) ||
      (validated.JWT_REFRESH_TTL_SECONDS !== undefined &&
        validated.JWT_REFRESH_TTL_SECONDS !== 604_800) ||
      (validated.BCRYPT_ROUNDS !== undefined && validated.BCRYPT_ROUNDS !== 12) ||
      (validated.LOGIN_FAILURE_LIMIT !== undefined && validated.LOGIN_FAILURE_LIMIT !== 5) ||
      (validated.LOGIN_LOCKOUT_SECONDS !== undefined && validated.LOGIN_LOCKOUT_SECONDS !== 900) ||
      (validated.PASSWORD_RESET_TTL_SECONDS !== undefined &&
        validated.PASSWORD_RESET_TTL_SECONDS !== 900)
    ) {
      throw new Error('Production authentication settings must match the Phase 1 security policy');
    }
  }

  if (validated.API_PORT === undefined && validated.PORT === undefined) {
    throw new Error('API_PORT or PORT must be provided');
  }

  if (validated.REDIS_DB_CACHE === validated.REDIS_DB_QUEUE) {
    throw new Error('REDIS_DB_CACHE and REDIS_DB_QUEUE must be different logical databases');
  }

  return validated;
}
