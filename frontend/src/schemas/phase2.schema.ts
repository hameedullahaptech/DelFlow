import { z } from 'zod';
import { apiEnvelopeSchema } from './common.schema';

export const projectStatusSchema = z.enum(['active', 'archived']);
export const projectRoleSchema = z.enum(['owner', 'manager', 'contributor', 'viewer']);
export const taskStatusSchema = z.enum(['todo', 'in_progress', 'in_review', 'done']);
export const taskPrioritySchema = z.enum(['low', 'medium', 'high', 'urgent']);

export const projectSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  description: z.string().nullable(),
  status: projectStatusSchema,
  ownerId: z.string().uuid(),
  viewerRole: projectRoleSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const projectListSchema = z.object({
  items: z.array(projectSchema),
  meta: z.object({ total: z.number().int(), page: z.number().int(), pageSize: z.number().int() }),
});

export const projectMemberSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  userId: z.string().uuid(),
  role: projectRoleSchema,
  joinedAt: z.string(),
  email: z.string().email(),
  firstName: z.string(),
  lastName: z.string(),
});

export const taskSchema = z.object({
  id: z.string().uuid(),
  projectId: z.string().uuid(),
  title: z.string().min(1),
  description: z.string().nullable(),
  status: taskStatusSchema,
  priority: taskPrioritySchema,
  assigneeId: z.string().uuid().nullable(),
  createdBy: z.string().uuid(),
  dueDate: z.string().nullable(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const taskListSchema = z.object({
  items: z.array(taskSchema),
  meta: z.object({ total: z.number().int(), page: z.number().int(), pageSize: z.number().int() }),
});

export const commentSchema = z.object({
  id: z.string().uuid(),
  taskId: z.string().uuid(),
  authorId: z.string().uuid(),
  content: z.string(),
  rawContent: z.string(),
  mentionUserIds: z.array(z.string().uuid()),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const commentListSchema = z.object({
  items: z.array(commentSchema),
  meta: z.object({ total: z.number().int(), page: z.number().int(), pageSize: z.number().int() }),
});

export const attachmentSchema = z.object({
  id: z.string().uuid(),
  taskId: z.string().uuid(),
  uploadedBy: z.string().uuid(),
  fileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.string(),
  createdAt: z.string(),
});

export const attachmentDownloadSchema = attachmentSchema.extend({
  downloadUrl: z.string(),
  expiresAt: z.string(),
});

export const attachmentListSchema = z.object({
  items: z.array(attachmentSchema),
  meta: z.object({ total: z.number().int(), page: z.number().int(), pageSize: z.number().int() }),
});

export const createProjectSchema = z.object({
  name: z.string().trim().min(1, 'Project name is required').max(200),
  description: z.string().trim().max(2000).optional(),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(255),
  description: z.string().trim().max(10_000).optional(),
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  assigneeId: z.string().uuid().nullable().optional(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date')
    .optional(),
});

export const createCommentSchema = z.object({
  content: z.string().trim().min(1, 'Comment cannot be empty').max(5000),
});

export const projectResponseSchema = apiEnvelopeSchema(projectSchema);
export const projectListResponseSchema = apiEnvelopeSchema(projectListSchema);
export const taskResponseSchema = apiEnvelopeSchema(taskSchema);
export const taskListResponseSchema = apiEnvelopeSchema(taskListSchema);
export const commentListResponseSchema = apiEnvelopeSchema(commentListSchema);
export const attachmentListResponseSchema = apiEnvelopeSchema(attachmentListSchema);
export const attachmentDownloadResponseSchema = apiEnvelopeSchema(attachmentDownloadSchema);
