import { searchResponseSchema } from '@/schemas/search.schema';
import type { SearchQuery, SearchResponse } from '@/types/search.type';
import { apiClient } from './api-client';
import { parseApiEnvelope } from './envelope';

function cleanParams(query: SearchQuery): Record<string, string | number> {
  const params: Record<string, string | number> = { q: query.q };
  if (query.type) params.type = query.type;
  if (query.projectId) params.projectId = query.projectId;
  if (query.page) params.page = query.page;
  if (query.limit) params.limit = query.limit;
  return params;
}

export async function search(query: SearchQuery, signal?: AbortSignal): Promise<SearchResponse> {
  const response = await apiClient.get('/search', { params: cleanParams(query), signal });
  return parseApiEnvelope(response.data, searchResponseSchema);
}

export async function searchProject(
  projectId: string,
  query: SearchQuery,
  signal?: AbortSignal,
): Promise<SearchResponse> {
  const response = await apiClient.get(`/projects/${encodeURIComponent(projectId)}/search`, {
    params: cleanParams(query),
    signal,
  });
  return parseApiEnvelope(response.data, searchResponseSchema);
}

export async function searchProjectTasks(
  projectId: string,
  query: SearchQuery,
  signal?: AbortSignal,
): Promise<SearchResponse> {
  const response = await apiClient.get(`/projects/${encodeURIComponent(projectId)}/tasks/search`, {
    params: cleanParams(query),
    signal,
  });
  return parseApiEnvelope(response.data, searchResponseSchema);
}
