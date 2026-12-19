import { z } from 'zod';

export const apiEnvelopeSchema = <T extends z.ZodTypeAny>(dataSchema: T) =>
  z.object({
    statusCode: z.number().int(),
    data: dataSchema,
    requestId: z.string().optional(),
    timestamp: z.string().optional(),
    meta: z.record(z.string(), z.unknown()).optional(),
  });

export const apiErrorSchema = z.object({
  statusCode: z.number().int(),
  message: z.union([z.string(), z.array(z.string())]),
  error: z.string().optional(),
  path: z.string().optional(),
  requestId: z.string().optional(),
  timestamp: z.string().optional(),
});

export const messageDataSchema = z.object({ message: z.string() });
