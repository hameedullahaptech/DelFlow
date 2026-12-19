import { z } from 'zod';
import { taskPrioritySchema, taskStatusSchema } from './phase2.schema';

export const reportPeriodSchema = z.object({
  from: z.string(),
  to: z.string(),
});

export const reportTotalsSchema = z.object({
  tasks: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
  open: z.number().int().nonnegative(),
  overdue: z.number().int().nonnegative(),
  completionRate: z.number(),
});

export const reportCompletionPointSchema = z.object({
  date: z.string(),
  completed: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative(),
});

export const reportBurndownPointSchema = z.object({
  date: z.string(),
  remaining: z.number().int().nonnegative(),
  ideal: z.number(),
});

export const reportWorkloadItemSchema = z.object({
  userId: z.string().uuid().nullable(),
  name: z.string(),
  open: z.number().int().nonnegative(),
  inProgress: z.number().int().nonnegative(),
  overdue: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});

export const reportOverdueTaskSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  dueDate: z.string().nullable(),
  status: taskStatusSchema,
  priority: taskPrioritySchema,
  assigneeId: z.string().uuid().nullable(),
  assigneeName: z.string().nullable(),
});

export const projectReportSummarySchema = z.object({
  projectId: z.string().uuid(),
  period: reportPeriodSchema,
  totals: reportTotalsSchema,
  completionOverTime: z.array(reportCompletionPointSchema),
  burndown: z.array(reportBurndownPointSchema),
  workload: z.array(reportWorkloadItemSchema),
  overdueTasks: z.array(reportOverdueTaskSchema),
  history: z.object({
    statusTransitionsAvailable: z.boolean(),
    note: z.string(),
  }),
});

export const reportExportStatusSchema = z.enum([
  'waiting',
  'active',
  'completed',
  'failed',
  'delayed',
]);
export const reportExportFormatSchema = z.enum(['csv', 'pdf']);

export const reportExportJobSchema = z.object({
  jobId: z.string(),
  status: reportExportStatusSchema,
  format: reportExportFormatSchema,
  requestedAt: z.string(),
  downloadUrl: z.string().nullable(),
});

export const reportExportStatusDataSchema = z.object({
  jobId: z.string(),
  status: reportExportStatusSchema,
  format: reportExportFormatSchema,
  projectId: z.string().uuid(),
  requestedAt: z.string(),
  completedAt: z.string().nullable(),
  rowCount: z.number().int().nullable(),
  downloadUrl: z.string().nullable(),
  errorMessage: z.string().nullable(),
});

export const reportSummaryQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const createReportExportSchema = z.object({
  format: reportExportFormatSchema,
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  status: z.enum(['all', 'todo', 'in_progress', 'in_review', 'done']).optional(),
  priority: z.enum(['all', 'low', 'medium', 'high', 'urgent']).optional(),
  assigneeId: z.string().uuid().nullable().optional(),
});
