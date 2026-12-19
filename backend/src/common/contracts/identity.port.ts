/** Minimal identity and authorization lookup surface required by common guards. */
export const AUTH_IDENTITY_PORT = Symbol('AUTH_IDENTITY_PORT');
export const PERMISSION_LOOKUP_PORT = Symbol('PERMISSION_LOOKUP_PORT');

export interface AuthIdentity {
  id: string;
  email: string;
  isActive: boolean;
  deletedAt: Date | null;
}

export interface AuthIdentityPort {
  findByIdForAuth(id: string): Promise<AuthIdentity | null>;
  getRoleNames(id: string): Promise<string[]>;
}

export interface PermissionLookupPort {
  getEffectivePermissions(userId: string): Promise<string[]>;
}
