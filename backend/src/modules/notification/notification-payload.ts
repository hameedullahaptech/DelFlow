import type { NotificationType, TaskPriority, TaskStatus } from '@prisma/client';

export interface NotificationPayload {
  title: string;
  message: string;
  actionUrl: string;
  taskId?: string;
  projectId?: string;
  actorId?: string;
  memberId?: string;
  commentId?: string;
  commentPreview?: string;
  oldStatus?: TaskStatus;
  newStatus?: TaskStatus;
  oldPriority?: TaskPriority;
  newPriority?: TaskPriority;
  dueDate?: string;
  reportExportId?: string;
  reportFormat?: 'csv' | 'pdf';
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_KEYS = new Set([
  'title',
  'message',
  'actionUrl',
  'taskId',
  'projectId',
  'actorId',
  'memberId',
  'commentId',
  'commentPreview',
  'oldStatus',
  'newStatus',
  'oldPriority',
  'newPriority',
  'dueDate',
  'reportExportId',
  'reportFormat',
]);

function safeUrl(value: unknown, frontendUrl: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) {
    throw new Error('Notification actionUrl is invalid');
  }
  const base = new URL(frontendUrl);
  const url = new URL(value, base);
  if (url.origin !== base.origin || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Notification actionUrl must be local to the configured application');
  }
  return `${url.pathname}${url.search}`;
}

/**
 * Runtime boundary for JSON persisted into notifications. Unknown keys are
 * rejected so secrets and storage keys cannot be smuggled into payloads.
 */
export function parseNotificationPayload(value: unknown, frontendUrl: string): NotificationPayload {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('Notification payload must be an object');
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!ALLOWED_KEYS.has(key)) throw new Error(`Notification payload key is not allowed: ${key}`);
  }
  for (const key of ['title', 'message', 'actionUrl'] as const) {
    if (typeof record[key] !== 'string') throw new Error(`Notification ${key} is required`);
  }
  if ((record.title as string).length > 200 || (record.message as string).length > 1000) {
    throw new Error('Notification payload text exceeds its limit');
  }
  for (const key of ['taskId', 'projectId', 'actorId', 'memberId', 'commentId', 'reportExportId']) {
    const id = record[key];
    if (id !== undefined && (typeof id !== 'string' || !UUID_PATTERN.test(id))) {
      throw new Error(`Notification ${key} must be a UUID`);
    }
  }
  for (const key of ['commentPreview'] as const) {
    if (record[key] !== undefined && typeof record[key] !== 'string') {
      throw new Error(`Notification ${key} must be a string`);
    }
  }
  return {
    title: record.title as string,
    message: record.message as string,
    actionUrl: safeUrl(record.actionUrl, frontendUrl),
    ...(record.taskId ? { taskId: record.taskId as string } : {}),
    ...(record.projectId ? { projectId: record.projectId as string } : {}),
    ...(record.actorId ? { actorId: record.actorId as string } : {}),
    ...(record.memberId ? { memberId: record.memberId as string } : {}),
    ...(record.commentId ? { commentId: record.commentId as string } : {}),
    ...(record.commentPreview
      ? { commentPreview: (record.commentPreview as string).slice(0, 500) }
      : {}),
    ...(record.oldStatus ? { oldStatus: record.oldStatus as TaskStatus } : {}),
    ...(record.newStatus ? { newStatus: record.newStatus as TaskStatus } : {}),
    ...(record.oldPriority ? { oldPriority: record.oldPriority as TaskPriority } : {}),
    ...(record.newPriority ? { newPriority: record.newPriority as TaskPriority } : {}),
    ...(record.dueDate ? { dueDate: String(record.dueDate).slice(0, 40) } : {}),
    ...(record.reportExportId ? { reportExportId: record.reportExportId as string } : {}),
    ...(record.reportFormat === 'csv' || record.reportFormat === 'pdf'
      ? { reportFormat: record.reportFormat }
      : {}),
  };
}

export function formatStatus(status: TaskStatus): string {
  return status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function isNotificationType(value: unknown): value is NotificationType {
  return (
    value === 'task_assigned' ||
    value === 'task_status_changed' ||
    value === 'comment_mention' ||
    value === 'due_soon' ||
    value === 'project_invite' ||
    value === 'report_ready'
  );
}
