export interface Attachment {
  id: string;
  taskId: string;
  uploadedBy: string;
  fileName: string;
  mimeType: string;
  sizeBytes: string;
  createdAt: string;
}

export interface AttachmentDownload {
  id: string;
  taskId: string;
  uploadedBy: string;
  fileName: string;
  mimeType: string;
  sizeBytes: string;
  createdAt: string;
  downloadUrl: string;
  expiresAt: string;
}

export interface AttachmentList {
  items: Attachment[];
  meta: { total: number; page: number; pageSize: number };
}
