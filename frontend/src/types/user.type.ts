import type { z } from 'zod';
import type {
  createUserSchema,
  listUsersQuerySchema,
  updateProfileSchema,
  updateUserSchema,
  userListSchema,
  userSchema,
} from '@/schemas/user.schema';

export type User = z.infer<typeof userSchema>;
export type UserList = z.infer<typeof userListSchema>;
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
