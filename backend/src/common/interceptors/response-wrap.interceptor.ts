import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { map, type Observable } from 'rxjs';
import { RESPONSE_WRAP_SKIP_KEY } from '../decorators/skip-response-wrap.decorator';
import type { RequestWithId } from '../interfaces/request-with-id.interface';
import { CorrelationContextService } from '../services/correlation-context.service';

export interface SuccessEnvelope<T> {
  statusCode: number;
  data: T;
  requestId: string;
  timestamp: string;
}

function isEnvelope(value: unknown): value is SuccessEnvelope<unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<SuccessEnvelope<unknown>>;
  return (
    typeof candidate.statusCode === 'number' &&
    typeof candidate.requestId === 'string' &&
    typeof candidate.timestamp === 'string' &&
    'data' in candidate
  );
}

@Injectable()
export class ResponseWrapInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly correlation: CorrelationContextService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const skip = this.reflector.getAllAndOverride<boolean>(RESPONSE_WRAP_SKIP_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const http = context.switchToHttp();
    const request = http.getRequest<RequestWithId>();
    const statusCode = http.getResponse<{ statusCode: number }>().statusCode;

    return next.handle().pipe(
      map((data: unknown) => {
        if (skip || isEnvelope(data)) return data;
        const envelope: SuccessEnvelope<unknown> = {
          statusCode,
          data,
          requestId: request.id ?? this.correlation.getId() ?? 'unknown',
          timestamp: new Date().toISOString(),
        };
        return envelope;
      }),
    );
  }
}
