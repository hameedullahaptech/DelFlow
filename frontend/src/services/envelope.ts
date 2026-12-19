import type { z } from 'zod';
import { apiEnvelopeSchema } from '@/schemas/common.schema';

export function parseApiEnvelope<T>(payload: unknown, dataSchema: z.ZodType<T>): T {
  const parsed = apiEnvelopeSchema(dataSchema).safeParse(payload);
  if (!parsed.success) throw new Error('The API returned an unexpected response.');
  return parsed.data.data as T;
}
