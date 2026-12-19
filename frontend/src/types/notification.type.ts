export type NotificationType =
  | 'task_assigned'
  | 'task_status_changed'
  | 'comment_mention'
  | 'due_soon'
  | 'project_invite';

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
  oldStatus?: string;
  newStatus?: string;
  oldPriority?: string;
  newPriority?: string;
  dueDate?: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: NotificationType;
  taskId?: string;
  projectId?: string;
  actorId?: string;
  commentId?: string;
  payload: NotificationPayload;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationList {
  items: NotificationItem[];
  meta: { total: number; page: number; pageSize: number };
}

export interface ListNotificationsQuery {
  page: number;
  pageSize: number;
  type: NotificationType | 'all';
  unreadOnly: boolean;
}

export interface UnreadNotificationCount {
  count: number;
}

export interface ReadAllNotificationsResult {
  updated: number;
}
