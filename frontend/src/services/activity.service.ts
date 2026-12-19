import { activityListSchema } from '@/schemas/phase3.schema';
import type { ActivityList } from '@/types/activity.type';
import { apiClient } from './api-client';
import { parseApiEnvelope } from './envelope';

function activityParams(page: number, pageSize: number): Record<string, number> {
  return { page, pageSize };
}

export async function listProjectActivity(
  projectId: string,
  page = 1,
  pageSize = 20,
  signal?: AbortSignal,
): Promise<ActivityList> {
  const response = await apiClient.get(`/projects/${encodeURIComponent(projectId)}/activity`, {
    params: activityParams(page, pageSize),
    signal,
  });
  return parseApiEnvelope(response.data, activityListSchema);
}

export async function listTaskActivity(
  taskId: string,
  page = 1,
  pageSize = 20,
  signal?: AbortSignal,
): Promise<ActivityList> {
  const response = await apiClient.get(`/tasks/${encodeURIComponent(taskId)}/activity`, {
    params: activityParams(page, pageSize),
    signal,
  });
  return parseApiEnvelope(response.data, activityListSchema);
}
