import { settingsResponseSchema } from '@/schemas/settings.schema';
import type { SettingsResponse, UpdateSettingsInput } from '@/types/settings.type';
import { apiClient } from './api-client';
import { ensureCsrfToken } from './csrf.service';
import { parseApiEnvelope } from './envelope';

export async function getMySettings(signal?: AbortSignal): Promise<SettingsResponse> {
  const response = await apiClient.get('/settings/me', { signal });
  return parseApiEnvelope(response.data, settingsResponseSchema);
}

export async function updateMySettings(input: UpdateSettingsInput): Promise<SettingsResponse> {
  await ensureCsrfToken();
  const response = await apiClient.patch('/settings/me', input);
  return parseApiEnvelope(response.data, settingsResponseSchema);
}

export async function getSystemSettings(signal?: AbortSignal): Promise<SettingsResponse> {
  const response = await apiClient.get('/settings/system', { signal });
  return parseApiEnvelope(response.data, settingsResponseSchema);
}

export async function updateSystemSettings(input: UpdateSettingsInput): Promise<SettingsResponse> {
  await ensureCsrfToken();
  const response = await apiClient.patch('/settings/system', input);
  return parseApiEnvelope(response.data, settingsResponseSchema);
}
