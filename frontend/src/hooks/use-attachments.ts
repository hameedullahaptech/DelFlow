'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteAttachment,
  getAttachmentDownload,
  listAttachments,
  uploadAttachments,
} from '@/services/attachments.service';
import { attachmentsQueryKeys } from './query-keys';

export function useAttachments(taskId: string) {
  return useQuery({
    queryKey: attachmentsQueryKeys.list(taskId),
    queryFn: ({ signal }) => listAttachments(taskId, {}, signal),
  });
}

export function useUploadAttachments(taskId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      files,
      onProgress,
    }: {
      files: File[];
      onProgress?: (percent: number) => void;
    }) => uploadAttachments(taskId, files, onProgress),
    onSuccess: () => client.invalidateQueries({ queryKey: attachmentsQueryKeys.list(taskId) }),
  });
}

export function useDeleteAttachment(taskId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteAttachment(id),
    onSuccess: () => client.invalidateQueries({ queryKey: attachmentsQueryKeys.list(taskId) }),
  });
}

export function useAttachmentDownload() {
  return useMutation({ mutationFn: (id: string) => getAttachmentDownload(id) });
}
