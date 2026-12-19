import { Injectable } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { RequestWithId } from '../interfaces/request-with-id.interface';
import { CorrelationContextService } from '../services/correlation-context.service';
import { auditIpStorage } from '../utils/audit-context';

const REQUEST_ID_HEADER = 'x-request-id';
const MAX_HEADER_LENGTH = 128;
const IP_PATTERN = /^[0-9a-fA-F:.]{1,45}$/;

@Injectable()
export class RequestIdMiddleware {
  constructor(private readonly correlation: CorrelationContextService) {}

  use(request: Request, response: Response, next: NextFunction): void {
    const incoming = request.header(REQUEST_ID_HEADER);
    const requestId =
      incoming && /^[a-zA-Z0-9._-]{1,128}$/.test(incoming)
        ? incoming
        : this.correlation.createId().slice(0, MAX_HEADER_LENGTH);

    (request as RequestWithId).id = requestId;
    response.setHeader(REQUEST_ID_HEADER, requestId);

    const forwarded = request.header('x-forwarded-for')?.split(',')[0]?.trim();
    const candidate = forwarded || request.ip || undefined;
    const ipAddress = candidate && IP_PATTERN.test(candidate) ? candidate : undefined;

    auditIpStorage.run(ipAddress, () => this.correlation.runWithId(requestId, () => next()));
  }
}
