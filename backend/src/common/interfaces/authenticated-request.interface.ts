import type { Request } from 'express';
import type { RequestWithId } from './request-with-id.interface';
import type { AuthenticatedUser } from './authenticated-user.interface';

export interface AuthenticatedRequest extends RequestWithId {
  user: AuthenticatedUser;
  headers: Request['headers'];
}
