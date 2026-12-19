import type { PermissionKey } from '../contracts/permission.contract';

export interface AuthenticatedUser {
  id: string;
  email: string;
  roles: string[];
  permissions: PermissionKey[];
  tokenJti: string;
  tokenExpiresAt: number;
}
