import { dashboardSummarySchema } from '@/schemas/phase3.schema';
import type { DashboardSummary } from '@/types/dashboard.type';
import { apiClient } from './api-client';
import { parseApiEnvelope } from './envelope';

export async function getDashboardSummary(signal?: AbortSignal): Promise<DashboardSummary> {
  const response = await apiClient.get('/dashboard/summary', { signal });
  return parseApiEnvelope(response.data, dashboardSummarySchema);
}
