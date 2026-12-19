import { commentListSchema, commentSchema } from '@/schemas/phase2.schema';
import type { Comment, CommentList, CreateCommentInput } from '@/types/comment.type';
import { apiClient } from './api-client';
import { ensureCsrfToken } from './csrf.service';
import { parseApiEnvelope } from './envelope';

export async function listComments(
  taskId: string,
  params: Record<string, string | number> = {},
  signal?: AbortSignal,
): Promise<CommentList> {
  const response = await apiClient.get(`/tasks/${encodeURIComponent(taskId)}/comments`, {
    params,
    signal,
  });
  return parseApiEnvelope(response.data, commentListSchema);
}

export async function createComment(taskId: string, input: CreateCommentInput): Promise<Comment> {
  await ensureCsrfToken();
  const response = await apiClient.post(`/tasks/${encodeURIComponent(taskId)}/comments`, input);
  return parseApiEnvelope(response.data, commentSchema);
}

export async function updateComment(id: string, content: string): Promise<Comment> {
  await ensureCsrfToken();
  const response = await apiClient.patch(`/comments/${encodeURIComponent(id)}`, { content });
  return parseApiEnvelope(response.data, commentSchema);
}

export async function deleteComment(id: string): Promise<void> {
  await ensureCsrfToken();
  await apiClient.delete(`/comments/${encodeURIComponent(id)}`);
}
