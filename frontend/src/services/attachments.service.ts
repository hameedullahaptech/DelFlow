import {
  attachmentDownloadSchema,
  attachmentListSchema,
  attachmentSchema,
} from '@/schemas/phase2.schema';
import type { Attachment, AttachmentDownload, AttachmentList } from '@/types/attachment.type';
import { apiClient } from './api-client';
import { ensureCsrfToken } from './csrf.service';
import { parseApiEnvelope } from './envelope';

export async function listAttachments(
  taskId: string,
  params: Record<string, string | number> = {},
  signal?: AbortSignal,
): Promise<AttachmentList> {
  const response = await apiClient.get(`/tasks/${encodeURIComponent(taskId)}/attachments`, {
    params,
    signal,
  });
  return parseApiEnvelope(response.data, attachmentListSchema);
}

export async function uploadAttachments(
  taskId: string,
  files: File[],
  onProgress?: (percent: number) => void,
): Promise<Attachment[]> {
  await ensureCsrfToken();
  const formData = new FormData();
  for (const file of files) formData.append('files', file, file.name);
  const response = await apiClient.post(
    `/tasks/${encodeURIComponent(taskId)}/attachments`,
    formData,
    {
      timeout: 60_000,
      onUploadProgress: (event) => {
        if (!onProgress || !event.total) return;
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      },
    },
  );
  return parseApiEnvelope(response.data, attachmentSchema.array());
}

export async function getAttachmentDownload(id: string): Promise<AttachmentDownload> {
  const response = await apiClient.get(`/attachments/${encodeURIComponent(id)}/download`);
  return parseApiEnvelope(response.data, attachmentDownloadSchema);
}

export async function deleteAttachment(id: string): Promise<void> {
  await ensureCsrfToken();
  await apiClient.delete(`/attachments/${encodeURIComponent(id)}`);
}
