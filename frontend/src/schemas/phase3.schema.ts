import { z } from 'zod';
import { apiEnvelopeSchema } from './common.schema';
import {
  projectRoleSchema,
  projectStatusSchema,
  taskPrioritySchema,
  taskStatusSchema,
} from './phase2.schema';

export const paginationMetaSchema = z.object({
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});

export const notificationTypeSchema = z.enum([
  'task_assigned',
  'task_status_changed',
  'comment_mention',
  'due_soon',
  'project_invite',
]);

export const notificationPayloadSchema = z.object({
  title: z.string().min(1),
  message: z.string(),
  actionUrl: z.string().min(1),
  taskId: z.string().optional(),
  projectId: z.string().optional(),
  actorId: z.string().optional(),
  memberId: z.string().optional(),
  commentId: z.string().optional(),
  commentPreview: z.string().optional(),
  oldStatus: taskStatusSchema.optional(),
  newStatus: taskStatusSchema.optional(),
  oldPriority: taskPrioritySchema.optional(),
  newPriority: taskPrioritySchema.optional(),
  dueDate: z.string().optional(),
});

export const notificationItemSchema = z.object({
  id: z.string().min(1),
  userId: z.string().min(1),
  type: notificationTypeSchema,
  taskId: z.string().optional(),
  projectId: z.string().optional(),
  actorId: z.string().optional(),
  commentId: z.string().optional(),
  payload: notificationPayloadSchema,
  isRead: z.boolean(),
  createdAt: z.string(),
});

export const notificationListSchema = z.object({
  items: z.array(notificationItemSchema),
  meta: paginationMetaSchema,
});

export const unreadCountSchema = z.object({ count: z.number().int().nonnegative() });

export const readAllNotificationsSchema = z.object({ updated: z.number().int().nonnegative() });

export const activityItemSchema = z.object({
  id: z.string().min(1),
  action: z.string().min(1),
  description: z.string(),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  actor: z.object({ id: z.string().min(1), name: z.string().min(1) }).nullable(),
  createdAt: z.string(),
});

export const activityListSchema = z.object({
  items: z.array(activityItemSchema),
  meta: paginationMetaSchema,
});

export const dashboardSummarySchema = z.object({
  stats: z.object({
    totalProjects: z.number().int().nonnegative(),
    openTasks: z.number().int().nonnegative(),
    completedThisWeek: z.number().int().nonnegative(),
    overdueTasks: z.number().int().nonnegative(),
    unreadNotifications: z.number().int().nonnegative(),
  }),
  charts: z.object({
    statusDistribution: z.array(
      z.object({ label: z.string(), value: z.number().int().nonnegative() }),
    ),
    completionTrend: z.array(
      z.object({
        date: z.string(),
        completed: z.number().int().nonnegative(),
        created: z.number().int().nonnegative(),
      }),
    ),
  }),
  recentProjects: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string(),
      status: projectStatusSchema,
      updatedAt: z.string(),
      viewerRole: projectRoleSchema,
    }),
  ),
  recentTasks: z.array(
    z.object({
      id: z.string().min(1),
      title: z.string(),
      status: taskStatusSchema,
      priority: taskPrioritySchema,
      projectId: z.string().min(1),
      projectName: z.string(),
      dueDate: z.string().nullable(),
      updatedAt: z.string(),
    }),
  ),
  recentActivity: z.array(activityItemSchema),
  recentNotifications: z.array(notificationItemSchema),
});

export const notificationListResponseSchema = apiEnvelopeSchema(notificationListSchema);
export const unreadCountResponseSchema = apiEnvelopeSchema(unreadCountSchema);
export const readAllNotificationsResponseSchema = apiEnvelopeSchema(readAllNotificationsSchema);
export const notificationResponseSchema = apiEnvelopeSchema(notificationItemSchema);
export const activityListResponseSchema = apiEnvelopeSchema(activityListSchema);
export const dashboardSummaryResponseSchema = apiEnvelopeSchema(dashboardSummarySchema);
