import type { PermissionKey } from '../permissions/permission.catalog';

export interface UserCredentials {
  id: string;
  email: string;
  passwordHash: string;
  isActive: boolean;
  deletedAt: Date | null;
}

export interface AuthUserRecord {
  id: string;
  email: string;
  isActive: boolean;
  deletedAt: Date | null;
}

export interface SafeUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  timezone: string;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  roles: string[];
  permissions?: PermissionKey[];
}

export interface UserWithRoles {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
  timezone: string;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  roles: { role: { name: string } }[];
}

export interface UserListQuery {
  page: number;
  pageSize: number;
  search?: string;
  isActive?: boolean;
}
