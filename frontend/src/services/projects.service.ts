import {
  projectListSchema,
  projectMemberSchema,
  projectSchema,
  taskListSchema,
  taskSchema,
} from '@/schemas/phase2.schema';
import type { ListTasksQuery } from '@/types/task.type';
import type {
  AddProjectMemberInput,
  CreateProjectInput,
  ListProjectsQuery,
  Project,
  ProjectList,
  ProjectMember,
  UpdateProjectInput,
} from '@/types/project.type';
import type { CreateTaskInput, Task, TaskList } from '@/types/task.type';
import { apiClient } from './api-client';
import { ensureCsrfToken } from './csrf.service';
import { parseApiEnvelope } from './envelope';

export async function listProjects(
  query: ListProjectsQuery,
  signal?: AbortSignal,
): Promise<ProjectList> {
  const params: Record<string, string | number> = {
    page: query.page,
    pageSize: query.pageSize,
    sort: query.sort,
    order: query.order,
  };
  if (query.status !== 'all') params.status = query.status;
  if (query.search.trim()) params.search = query.search.trim();
  const response = await apiClient.get('/projects', { params, signal });
  return parseApiEnvelope(response.data, projectListSchema);
}

export async function getProject(id: string): Promise<Project> {
  const response = await apiClient.get(`/projects/${encodeURIComponent(id)}`);
  return parseApiEnvelope(response.data, projectSchema);
}

export async function createProject(input: CreateProjectInput): Promise<Project> {
  await ensureCsrfToken();
  const response = await apiClient.post('/projects', input);
  return parseApiEnvelope(response.data, projectSchema);
}

export async function updateProject(id: string, input: UpdateProjectInput): Promise<Project> {
  await ensureCsrfToken();
  const response = await apiClient.patch(`/projects/${encodeURIComponent(id)}`, input);
  return parseApiEnvelope(response.data, projectSchema);
}

export async function deleteProject(id: string): Promise<void> {
  await ensureCsrfToken();
  await apiClient.delete(`/projects/${encodeURIComponent(id)}`);
}

export async function listProjectMembers(projectId: string): Promise<ProjectMember[]> {
  const response = await apiClient.get(`/projects/${encodeURIComponent(projectId)}/members`);
  return parseApiEnvelope(response.data, projectMemberSchema.array());
}

export async function addProjectMember(
  projectId: string,
  input: AddProjectMemberInput,
): Promise<ProjectMember> {
  await ensureCsrfToken();
  const response = await apiClient.post(
    `/projects/${encodeURIComponent(projectId)}/members`,
    input,
  );
  return parseApiEnvelope(response.data, projectMemberSchema);
}

export async function removeProjectMember(projectId: string, userId: string): Promise<void> {
  await ensureCsrfToken();
  await apiClient.delete(
    `/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
  );
}

export async function changeProjectMemberRole(
  projectId: string,
  userId: string,
  role: ProjectMember['role'],
): Promise<ProjectMember> {
  await ensureCsrfToken();
  const response = await apiClient.patch(
    `/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
    { role },
  );
  return parseApiEnvelope(response.data, projectMemberSchema);
}

export async function listTasks(
  projectId: string,
  query: ListTasksQuery,
  signal?: AbortSignal,
): Promise<TaskList> {
  const params = Object.fromEntries(
    Object.entries(query)
      .filter(
        ([, value]) => value !== '' && value !== 'all' && value !== undefined && value !== null,
      )
      .map(([key, value]) => [key, String(value)]),
  );
  const response = await apiClient.get(`/projects/${encodeURIComponent(projectId)}/tasks`, {
    params,
    signal,
  });
  return parseApiEnvelope(response.data, taskListSchema);
}

export async function createTask(projectId: string, input: CreateTaskInput): Promise<Task> {
  await ensureCsrfToken();
  const response = await apiClient.post(`/projects/${encodeURIComponent(projectId)}/tasks`, input);
  return parseApiEnvelope(response.data, taskSchema);
}
