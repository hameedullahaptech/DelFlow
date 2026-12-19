import { z } from 'zod';

export const searchTypeSchema = z.enum(['task', 'project', 'comment']);

export const searchProjectResultSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  type: z.literal('project'),
});

export const searchTaskResultSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  projectId: z.string(),
  projectName: z.string(),
  status: z.string(),
  type: z.literal('task'),
});

export const searchCommentResultSchema = z.object({
  id: z.string(),
  taskId: z.string(),
  projectId: z.string(),
  preview: z.string(),
  type: z.literal('comment'),
});

export const searchResponseSchema = z.object({
  query: z.string(),
  normalizedQuery: z.string(),
  meta: z.object({
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    pageSize: z.number().int().positive(),
  }),
  projects: z.array(searchProjectResultSchema),
  tasks: z.array(searchTaskResultSchema),
  comments: z.array(searchCommentResultSchema),
});
