import { roleListSchema, roleSchema } from '@/schemas/role.schema';
import type { CreateRoleInput, Role, RoleList, UpdateRoleInput } from '@/types/role.type';
import { apiClient } from './api-client';
import { ensureCsrfToken } from './csrf.service';
import { parseApiEnvelope } from './envelope';

export async function listRoles(): Promise<RoleList> {
  const response = await apiClient.get('/roles');
  return parseApiEnvelope(response.data, roleListSchema);
}

export async function createRole(input: CreateRoleInput): Promise<Role> {
  await ensureCsrfToken();
  const response = await apiClient.post('/roles', input);
  return parseApiEnvelope(response.data, roleSchema);
}

export async function updateRole(id: string, input: UpdateRoleInput): Promise<Role> {
  await ensureCsrfToken();
  const response = await apiClient.patch(`/roles/${encodeURIComponent(id)}`, input);
  return parseApiEnvelope(response.data, roleSchema);
}

export async function deleteRole(id: string): Promise<void> {
  await ensureCsrfToken();
  await apiClient.delete(`/roles/${encodeURIComponent(id)}`);
}

export async function assignRole(roleId: string, userId: string): Promise<void> {
  await ensureCsrfToken();
  await apiClient.post(
    `/roles/${encodeURIComponent(roleId)}/assign/${encodeURIComponent(userId)}`,
    {},
  );
}

export async function removeRole(roleId: string, userId: string): Promise<void> {
  await ensureCsrfToken();
  await apiClient.delete(
    `/roles/${encodeURIComponent(roleId)}/assign/${encodeURIComponent(userId)}`,
  );
}
