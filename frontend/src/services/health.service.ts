import { healthResponseSchema } from '@/schemas/health.schema';
import type { HealthData } from '@/types/health.type';
import { apiClient } from './api-client';

export async function getHealth(signal?: AbortSignal): Promise<HealthData> {
  const response = await apiClient.get<unknown>('/health', { signal });
  return healthResponseSchema.parse(response.data).data;
}
