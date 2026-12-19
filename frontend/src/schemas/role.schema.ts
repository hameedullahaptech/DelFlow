import { z } from 'zod';
import { apiEnvelopeSchema } from './common.schema';

export const ROLE_NAME_MESSAGE = 'Use lowercase snake_case, starting with a letter';

export const roleSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  isSystem: z.boolean(),
  permissions: z.array(z.string()),
  userCount: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const roleListSchema = z.object({
  items: z.array(roleSchema),
  total: z.number().int().nonnegative(),
});

export const createRoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Role name must be at least 2 characters')
    .max(50, 'Role name must be at most 50 characters')
    .regex(/^[a-z][a-z0-9_]*$/, ROLE_NAME_MESSAGE),
  description: z.string().trim().max(500).optional(),
  permissionKeys: z.array(z.string()).min(1, 'Select at least one permission'),
});

export const updateRoleSchema = z.object({
  description: z.string().trim().max(500).optional(),
  permissionKeys: z.array(z.string()).min(1, 'Select at least one permission').optional(),
});

export const roleResponseSchema = apiEnvelopeSchema(roleSchema);
export const roleListResponseSchema = apiEnvelopeSchema(roleListSchema);
