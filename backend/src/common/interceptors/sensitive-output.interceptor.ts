import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { map, type Observable } from 'rxjs';
import { sanitizeOutput } from '../utils/sensitive-output';

const TOKEN_ISSUING_HANDLERS = new Set(['login', 'refresh']);

@Injectable()
export class SensitiveOutputInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const allowTokens =
      context.getClass().name === 'AuthController' &&
      TOKEN_ISSUING_HANDLERS.has(context.getHandler().name);
    return next.handle().pipe(map((data: unknown) => sanitizeOutput(data, allowTokens)));
  }
}
