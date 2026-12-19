'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createComment,
  deleteComment,
  listComments,
  updateComment,
} from '@/services/comments.service';
import type { CreateCommentInput } from '@/types/comment.type';
import { commentsQueryKeys } from './query-keys';

export function useComments(taskId: string) {
  return useQuery({
    queryKey: commentsQueryKeys.list(taskId),
    queryFn: ({ signal }) => listComments(taskId, {}, signal),
  });
}

export function useCreateComment(taskId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCommentInput) => createComment(taskId, input),
    onSuccess: () => client.invalidateQueries({ queryKey: commentsQueryKeys.list(taskId) }),
  });
}

export function useUpdateComment(taskId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; content: string }) => updateComment(input.id, input.content),
    onSuccess: () => client.invalidateQueries({ queryKey: commentsQueryKeys.list(taskId) }),
  });
}

export function useDeleteComment(taskId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteComment(id),
    onSuccess: () => client.invalidateQueries({ queryKey: commentsQueryKeys.list(taskId) }),
  });
}
