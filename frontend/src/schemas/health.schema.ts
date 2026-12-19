import { z } from 'zod';

export const dependencyHealthSchema = z.object({
  status: z.enum(['up', 'down']),
  responseTimeMs: z.number().nonnegative(),
  error: z.string().optional(),
});

export const healthDataSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  appName: z.string(),
  environment: z.string(),
  version: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  timestamp: z.string(),
  checks: z.object({
    database: dependencyHealthSchema,
    redis: dependencyHealthSchema,
    queue: dependencyHealthSchema,
  }),
});

export const apiSuccessSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    statusCode: z.number().int(),
    data: dataSchema,
    requestId: z.string(),
    timestamp: z.string(),
    meta: z.record(z.string(), z.unknown()).optional(),
  });

export const healthResponseSchema = apiSuccessSchema(healthDataSchema);
