import { z } from 'zod';
import { apiEnvelopeSchema } from './common.schema';

export const permissionSchema = z.object({
  key: z.string(),
  description: z.string(),
  baseline: z.boolean(),
});

export const permissionListSchema = z.array(permissionSchema);
export const permissionListResponseSchema = apiEnvelopeSchema(permissionListSchema);
