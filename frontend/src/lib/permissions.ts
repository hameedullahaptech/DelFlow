import type { AuthUser } from '@/types/auth.type';

export function userCan(user: AuthUser | null | undefined, permission: string): boolean {
  if (!user) return false;
  return user.permissions.includes(permission);
}
