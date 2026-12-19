import { randomUUID } from 'node:crypto';
import type {
  JobStatus,
  NotificationType,
  ProjectRole,
  TaskPriority,
  TaskStatus,
} from '@prisma/client';
import type { DomainEvent } from './domain-event.interface';

export const DOMAIN_EVENTS = {
  TASK_CREATED: 'task.created',
  TASK_UPDATED: 'task.updated',
  TASK_ASSIGNED: 'task.assigned',
  TASK_STATUS_CHANGED: 'task.status_changed',
  TASK_DUE_SOON: 'task.due_soon',
  TASK_DELETED: 'task.deleted',
  COMMENT_CREATED: 'comment.created',
  PROJECT_CREATED: 'project.created',
  PROJECT_UPDATED: 'project.updated',
  PROJECT_DELETED: 'project.deleted',
  PROJECT_MEMBER_ADDED: 'project.member.added',
  PROJECT_MEMBER_REMOVED: 'project.member.removed',
  PROJECT_MEMBER_ROLE_CHANGED: 'project.member.role_changed',
  NOTIFICATION_CREATED: 'notification.created',
  NOTIFICATION_READ: 'notification.read',
  NOTIFICATION_DELETED: 'notification.deleted',
  AUDIT_RECORDED: 'audit.recorded',
  JOB_STATUS_CHANGED: 'job.status_changed',
} as const;

export type DomainEventName = (typeof DOMAIN_EVENTS)[keyof typeof DOMAIN_EVENTS];

export interface TaskDomainEventPayload {
  taskId: string;
  projectId: string;
  actorId: string;
  taskTitle: string;
  projectName: string;
  assigneeId?: string | null;
  previousAssigneeId?: string | null;
  status?: TaskStatus;
  previousStatus?: TaskStatus;
  priority?: TaskPriority;
  previousPriority?: TaskPriority;
  dueDate?: string | null;
  previousDueDate?: string | null;
}

export interface CommentDomainEventPayload {
  commentId: string;
  taskId: string;
  projectId: string;
  actorId: string;
  actorName: string;
  taskTitle: string;
  projectName: string;
  commentPreview: string;
  mentionUserIds: string[];
}

export interface ProjectDomainEventPayload {
  projectId: string;
  actorId: string;
  projectName: string;
  status?: string;
  previousStatus?: string;
}

export interface ProjectMemberDomainEventPayload {
  projectId: string;
  actorId: string;
  userId: string;
  role: ProjectRole;
  projectName: string;
  previousRole?: ProjectRole;
}

export interface NotificationDomainEventPayload {
  userId: string;
  notificationId?: string;
  type?: NotificationType;
  count?: number;
}

export interface DueSoonDomainEventPayload {
  taskId: string;
  projectId: string;
  dueDate: string;
  jobId: string;
}

export interface AuditRecordedPayload {
  actorId?: string | null;
  projectId?: string | null;
  taskId?: string | null;
  module: string;
  action: string;
  entityId: string;
  oldData?: Record<string, unknown> | null;
  newData?: Record<string, unknown> | null;
}

export interface JobStatusChangedPayload {
  queueName: string;
  jobId: string;
  status: JobStatus;
  userId?: string;
}

export function createDomainEvent<TPayload>(
  type: string,
  payload: TPayload,
  correlationId?: string,
): DomainEvent<TPayload> {
  return {
    id: randomUUID(),
    type,
    occurredAt: new Date().toISOString(),
    payload,
    ...(correlationId ? { correlationId } : {}),
  };
}
