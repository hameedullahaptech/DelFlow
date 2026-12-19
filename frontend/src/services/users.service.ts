import { userListSchema, userSchema } from '@/schemas/user.schema';
import type {
  CreateUserInput,
  ListUsersQuery,
  UpdateProfileInput,
  UpdateUserInput,
  User,
  UserList,
} from '@/types/user.type';
import { apiClient } from './api-client';
import { ensureCsrfToken } from './csrf.service';
import { parseApiEnvelope } from './envelope';

export async function listUsers(query: ListUsersQuery, signal?: AbortSignal): Promise<UserList> {
  const params: Record<string, string | number> = {
    page: query.page,
    pageSize: query.pageSize,
    search: query.search,
  };
  if (query.isActive !== 'all') params.isActive = query.isActive;
  const response = await apiClient.get('/users', { params, signal });
  return parseApiEnvelope(response.data, userListSchema);
}

export async function getUser(id: string): Promise<User> {
  const response = await apiClient.get(`/users/${encodeURIComponent(id)}`);
  return parseApiEnvelope(response.data, userSchema);
}

export async function createUser(input: CreateUserInput): Promise<User> {
  await ensureCsrfToken();
  const response = await apiClient.post('/users', input);
  return parseApiEnvelope(response.data, userSchema);
}

export async function updateUser(id: string, input: UpdateUserInput): Promise<User> {
  await ensureCsrfToken();
  const response = await apiClient.patch(`/users/${encodeURIComponent(id)}`, input);
  return parseApiEnvelope(response.data, userSchema);
}

export async function setUserActive(id: string, isActive: boolean): Promise<User> {
  await ensureCsrfToken();
  const action = isActive ? 'reactivate' : 'deactivate';
  const response = await apiClient.post(`/users/${encodeURIComponent(id)}/${action}`, {});
  return parseApiEnvelope(response.data, userSchema);
}

export async function deleteUser(id: string): Promise<void> {
  await ensureCsrfToken();
  await apiClient.delete(`/users/${encodeURIComponent(id)}`);
}

export async function getProfile(): Promise<User> {
  const response = await apiClient.get('/profile');
  return parseApiEnvelope(response.data, userSchema);
}

export async function updateProfile(input: UpdateProfileInput): Promise<User> {
  await ensureCsrfToken();
  const response = await apiClient.patch('/profile', input);
  return parseApiEnvelope(response.data, userSchema);
}
