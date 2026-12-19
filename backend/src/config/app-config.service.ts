import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AppSettings,
  AuthSettings,
  Configuration,
  DatabaseSettings,
  JwtSettings,
  QueueSettings,
  RateLimitSettings,
  RedisSettings,
  SmtpSettings,
  StorageSettings,
} from './configuration';

type ConfigPath = keyof Configuration;

@Injectable()
export class AppConfigService {
  constructor(private readonly configService: ConfigService<Configuration, true>) {}

  private get<K extends ConfigPath>(key: K): Configuration[K] {
    return this.configService.getOrThrow<Configuration[K]>(key);
  }

  get app(): AppSettings {
    return this.get('app');
  }

  get database(): DatabaseSettings {
    return this.get('database');
  }

  get redis(): RedisSettings {
    return this.get('redis');
  }

  get queue(): QueueSettings {
    return this.get('queue');
  }

  get smtp(): SmtpSettings {
    return this.get('smtp');
  }

  get rateLimit(): RateLimitSettings {
    return this.get('rateLimit');
  }

  get jwt(): JwtSettings {
    return this.get('jwt');
  }

  get auth(): AuthSettings {
    return this.get('auth');
  }

  get storage(): StorageSettings {
    return this.get('storage');
  }

  get corsOrigins(): string[] {
    return this.get('corsOrigins');
  }

  get logLevel(): string {
    return this.get('logLevel');
  }

  get isProduction(): boolean {
    return this.app.environment === 'production';
  }

  get isDebugEnabled(): boolean {
    return !this.isProduction && this.logLevel === 'debug';
  }

  /** Empty means forwarded client headers are ignored and request.ip is used. */
  get trustedProxies(): string[] {
    return this.get('trustedProxies');
  }
}
