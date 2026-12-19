import type { LoggerService } from '@nestjs/common';
import { correlationStorage } from './correlation-storage';
import { redactForLogging } from './safe-log-payload';

type LogLevel = 'error' | 'warn' | 'info' | 'debug' | 'verbose' | 'fatal';

const LEVEL_RANK: Record<LogLevel, number> = {
  error: 10,
  fatal: 10,
  warn: 20,
  info: 30,
  debug: 40,
  verbose: 50,
};

export interface JsonLoggerOptions {
  service: string;
  logLevel: string;
  isProduction: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function withoutStacks(value: unknown): unknown {
  const sanitized = redactForLogging(value);
  if (value instanceof Error && isRecord(sanitized)) return sanitized.message;
  return sanitized;
}

export class JsonLoggerService implements LoggerService {
  private readonly threshold: number;

  constructor(private readonly options: JsonLoggerOptions) {
    const configured = options.logLevel as LogLevel;
    const base = options.isProduction ? 'info' : configured;
    this.threshold = LEVEL_RANK[base] ?? LEVEL_RANK.info;
  }

  log(message: unknown, context?: string): void {
    this.write('info', message, context);
  }

  error(
    message: unknown,
    stackOrContext?: string | Record<string, unknown>,
    context?: string,
  ): void {
    if (typeof stackOrContext === 'object' && stackOrContext !== null) {
      this.write('error', message, context, stackOrContext);
      return;
    }
    const stack =
      typeof stackOrContext === 'string' && stackOrContext.includes('\n')
        ? stackOrContext
        : undefined;
    const resolvedContext = context ?? (stack === undefined ? stackOrContext : undefined);
    this.write('error', message, resolvedContext, { stack });
  }

  warn(message: unknown, contextOrMeta?: string | Record<string, unknown>, context?: string): void {
    if (typeof contextOrMeta === 'object' && contextOrMeta !== null) {
      this.write('warn', message, context, contextOrMeta);
      return;
    }
    this.write('warn', message, contextOrMeta);
  }

  debug(message: unknown, context?: string): void {
    this.write('debug', message, context);
  }

  verbose(message: unknown, context?: string): void {
    this.write('verbose', message, context);
  }

  fatal(message: unknown, context?: string): void {
    this.write('fatal', message, context);
  }

  private write(
    level: LogLevel,
    message: unknown,
    context?: string,
    meta?: Record<string, unknown>,
  ): void {
    if (LEVEL_RANK[level] > this.threshold) return;

    const requestId = correlationStorage.getStore();
    // Stack traces and sensitive values are not safe log payloads. Every message
    // and metadata value is copied through centralized redaction before emission.
    const payload = {
      timestamp: new Date().toISOString(),
      level,
      service: this.options.service,
      context,
      requestId,
      message: withoutStacks(message),
      ...(meta ? (withoutStacks(meta) as Record<string, unknown>) : {}),
    };

    const line = `${JSON.stringify(payload)}\n`;
    if (level === 'error' || level === 'fatal') {
      process.stderr.write(line);
    } else {
      process.stdout.write(line);
    }
  }
}
