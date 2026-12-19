import type { z } from 'zod';
import type {
  createRoleSchema,
  roleListSchema,
  roleSchema,
  updateRoleSchema,
} from '@/schemas/role.schema';

export type Role = z.infer<typeof roleSchema>;
export type RoleList = z.infer<typeof roleListSchema>;
export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
