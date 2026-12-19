import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { RequestWithId } from '../interfaces/request-with-id.interface';
import { CorrelationContextService } from '../services/correlation-context.service';
import { JsonLoggerService } from '../utils/json-logger.service';

export interface ErrorResponse {
  statusCode: number;
  message: string | string[];
  error: string;
  path: string;
  requestId: string;
  timestamp: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(
    private readonly logger: JsonLoggerService,
    private readonly correlation: CorrelationContextService,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<RequestWithId>();
    const response = context.getResponse<{
      status: (code: number) => { json: (body: ErrorResponse) => void };
    }>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const message = this.getMessage(exception, status);
    const body: ErrorResponse = {
      statusCode: status,
      message,
      error: this.getErrorLabel(status),
      path: request.originalUrl ?? request.url ?? 'unknown',
      requestId: request.id ?? this.correlation.getId() ?? 'unknown',
      timestamp: new Date().toISOString(),
    };

    const meta = {
      method: request.method,
      path: body.path,
      statusCode: status,
      exception: exception instanceof Error ? exception.name : 'UnknownException',
    };
    if (status >= 500) {
      this.logger.error(exception instanceof Error ? exception : message, meta);
    } else {
      this.logger.warn(message, meta);
    }

    response.status(status).json(body);
  }

  private getErrorLabel(status: number): string {
    return (HttpStatus[status] ?? 'Error')
      .replace(/[_-]+/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (character) => character.toUpperCase());
  }

  private getMessage(exception: unknown, status: number): string | string[] {
    if (exception instanceof HttpException) {
      const response = exception.getResponse();
      if (typeof response === 'string') return response;
      if (typeof response === 'object' && response !== null && 'message' in response) {
        const value = (response as { message: unknown }).message;
        if (typeof value === 'string' || Array.isArray(value)) return value as string | string[];
      }
      return exception.message;
    }
    return status >= 500 ? 'Internal server error' : 'Request could not be processed';
  }
}
