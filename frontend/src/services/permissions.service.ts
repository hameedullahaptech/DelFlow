import { permissionListSchema } from '@/schemas/permission.schema';
import type { Permission } from '@/types/permission.type';
import { apiClient } from './api-client';
import { parseApiEnvelope } from './envelope';

export async function listPermissions(): Promise<Permission[]> {
  const response = await apiClient.get('/permissions');
  return parseApiEnvelope(response.data, permissionListSchema);
}
