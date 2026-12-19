import { taskSchema } from '@/schemas/phase2.schema';
import type { TaskPriority, TaskStatus, UpdateTaskInput } from '@/types/task.type';
import type { Task } from '@/types/task.type';
import { apiClient } from './api-client';
import { ensureCsrfToken } from './csrf.service';
import { parseApiEnvelope } from './envelope';

export async function getTask(id: string): Promise<Task> {
  const response = await apiClient.get(`/tasks/${encodeURIComponent(id)}`);
  return parseApiEnvelope(response.data, taskSchema);
}

export async function updateTask(id: string, input: UpdateTaskInput): Promise<Task> {
  await ensureCsrfToken();
  const response = await apiClient.patch(`/tasks/${encodeURIComponent(id)}`, input);
  return parseApiEnvelope(response.data, taskSchema);
}

export async function updateTaskStatus(id: string, status: TaskStatus): Promise<Task> {
  return updateTask(id, { status });
}

export async function updateTaskPriority(id: string, priority: TaskPriority): Promise<Task> {
  return updateTask(id, { priority });
}

export async function deleteTask(id: string): Promise<void> {
  await ensureCsrfToken();
  await apiClient.delete(`/tasks/${encodeURIComponent(id)}`);
}
