import { SetMetadata } from '@nestjs/common';
import type { PermissionKey } from '../contracts/permission.contract';

export const PERMISSIONS_KEY = 'delflow:permissions';

export const RequirePermissions = (...permissions: PermissionKey[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
