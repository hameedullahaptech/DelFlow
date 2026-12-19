import { z } from 'zod';
import { passwordSchema } from './auth.schema';
import { apiEnvelopeSchema } from './common.schema';

export const userSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  avatarUrl: z.string().nullable(),
  timezone: z.string(),
  isActive: z.boolean(),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  roles: z.array(z.string()),
  permissions: z.array(z.string()).optional(),
});

export const userListSchema = z.object({
  items: z.array(userSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});

export const createUserSchema = z.object({
  email: z.string().min(1, 'Email is required').email('Enter a valid email address'),
  password: passwordSchema,
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
  avatarUrl: z.string().url('Enter a valid URL').optional().or(z.literal('')),
  timezone: z.string().max(100).optional(),
});

export const updateUserSchema = z.object({
  firstName: z.string().trim().min(1).max(100).optional(),
  lastName: z.string().trim().min(1).max(100).optional(),
  avatarUrl: z.string().nullable().optional(),
  timezone: z.string().max(100).optional(),
  isActive: z.boolean().optional(),
});

export const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
  avatarUrl: z.string().trim().optional().or(z.literal('')),
  timezone: z.string().trim().min(1, 'Timezone is required').max(100),
});

export const listUsersQuerySchema = z.object({
  page: z.number().int().positive().default(1),
  pageSize: z.number().int().positive().default(20),
  search: z.string().default(''),
  isActive: z.enum(['all', 'true', 'false']).default('all'),
});

export const userResponseSchema = apiEnvelopeSchema(userSchema);
export const userListResponseSchema = apiEnvelopeSchema(userListSchema);
