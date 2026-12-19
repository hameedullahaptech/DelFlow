import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { CorrelationHeaders } from '../interfaces/request-with-id.interface';
import { correlationStorage } from '../utils/correlation-storage';

@Injectable()
export class CorrelationContextService {
  createId(): string {
    return randomUUID();
  }

  getId(): string | undefined {
    return correlationStorage.getStore();
  }

  runWithId<T>(id: string, callback: () => T): T {
    return correlationStorage.run(id, callback);
  }

  /** Attach the active correlation ID to a queue job for worker propagation. */
  toJobHeaders(): CorrelationHeaders {
    const requestId = this.getId();
    return requestId ? { requestId } : {};
  }
}
