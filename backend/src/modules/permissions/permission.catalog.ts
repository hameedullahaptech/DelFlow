export const PERMISSION_KEYS = {
  USERS_READ: 'users:read',
  USERS_CREATE: 'users:create',
  USERS_UPDATE: 'users:update',
  USERS_DELETE: 'users:delete',
  ROLES_READ: 'roles:read',
  ROLES_CREATE: 'roles:create',
  ROLES_UPDATE: 'roles:update',
  ROLES_DELETE: 'roles:delete',
  ROLES_ASSIGN: 'roles:assign',
  PROJECTS_READ: 'projects:read',
  PROJECTS_CREATE: 'projects:create',
  PROJECTS_UPDATE: 'projects:update',
  PROJECTS_DELETE: 'projects:delete',
  TASKS_READ: 'tasks:read',
  TASKS_CREATE: 'tasks:create',
  TASKS_UPDATE: 'tasks:update',
  TASKS_DELETE: 'tasks:delete',
  COMMENTS_READ: 'comments:read',
  COMMENTS_CREATE: 'comments:create',
  COMMENTS_UPDATE: 'comments:update',
  COMMENTS_DELETE: 'comments:delete',
  ATTACHMENTS_CREATE: 'attachments:create',
  ATTACHMENTS_READ: 'attachments:read',
  ATTACHMENTS_DELETE: 'attachments:delete',
  REPORTS_READ: 'reports:read',
  REPORTS_EXPORT: 'reports:export',
  SEARCH_READ: 'search:read',
  SETTINGS_READ: 'settings:read',
  SETTINGS_UPDATE: 'settings:update',
  JOBS_READ: 'jobs:read',
  JOBS_RETRY: 'jobs:retry',
} as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[keyof typeof PERMISSION_KEYS];

export interface PermissionDefinition {
  key: PermissionKey;
  description: string;
  baseline: boolean;
}

export const PERMISSION_CATALOG: readonly PermissionDefinition[] = [
  { key: PERMISSION_KEYS.USERS_READ, description: 'View users and user profiles', baseline: true },
  { key: PERMISSION_KEYS.USERS_CREATE, description: 'Create users', baseline: false },
  {
    key: PERMISSION_KEYS.USERS_UPDATE,
    description: 'Update users and account status',
    baseline: false,
  },
  { key: PERMISSION_KEYS.USERS_DELETE, description: 'Soft-delete users', baseline: false },
  { key: PERMISSION_KEYS.ROLES_READ, description: 'View roles and permissions', baseline: true },
  { key: PERMISSION_KEYS.ROLES_CREATE, description: 'Create custom roles', baseline: false },
  {
    key: PERMISSION_KEYS.ROLES_UPDATE,
    description: 'Update custom roles and permissions',
    baseline: false,
  },
  { key: PERMISSION_KEYS.ROLES_DELETE, description: 'Delete custom roles', baseline: false },
  {
    key: PERMISSION_KEYS.ROLES_ASSIGN,
    description: 'Assign and remove user roles',
    baseline: false,
  },
  {
    key: PERMISSION_KEYS.PROJECTS_READ,
    description: 'View projects the user belongs to',
    baseline: true,
  },
  { key: PERMISSION_KEYS.PROJECTS_CREATE, description: 'Create projects', baseline: true },
  {
    key: PERMISSION_KEYS.PROJECTS_UPDATE,
    description: 'Update projects and membership',
    baseline: true,
  },
  { key: PERMISSION_KEYS.PROJECTS_DELETE, description: 'Delete projects', baseline: true },
  { key: PERMISSION_KEYS.TASKS_READ, description: 'View tasks in member projects', baseline: true },
  { key: PERMISSION_KEYS.TASKS_CREATE, description: 'Create tasks', baseline: true },
  {
    key: PERMISSION_KEYS.TASKS_UPDATE,
    description: 'Update task status, priority and details',
    baseline: true,
  },
  { key: PERMISSION_KEYS.TASKS_DELETE, description: 'Delete tasks', baseline: true },
  { key: PERMISSION_KEYS.COMMENTS_READ, description: 'View task comments', baseline: true },
  {
    key: PERMISSION_KEYS.COMMENTS_CREATE,
    description: 'Create task comments and mentions',
    baseline: true,
  },
  {
    key: PERMISSION_KEYS.COMMENTS_UPDATE,
    description: 'Edit own task comments',
    baseline: true,
  },
  {
    key: PERMISSION_KEYS.COMMENTS_DELETE,
    description: 'Delete task comments',
    baseline: true,
  },
  {
    key: PERMISSION_KEYS.ATTACHMENTS_CREATE,
    description: 'Upload task attachments',
    baseline: true,
  },
  {
    key: PERMISSION_KEYS.ATTACHMENTS_READ,
    description: 'Download task attachments',
    baseline: true,
  },
  {
    key: PERMISSION_KEYS.ATTACHMENTS_DELETE,
    description: 'Delete task attachments',
    baseline: true,
  },
  { key: PERMISSION_KEYS.REPORTS_READ, description: 'View project reports', baseline: true },
  { key: PERMISSION_KEYS.REPORTS_EXPORT, description: 'Export project reports', baseline: true },
  { key: PERMISSION_KEYS.SEARCH_READ, description: 'Global full-text search', baseline: true },
  {
    key: PERMISSION_KEYS.SETTINGS_READ,
    description: 'View system-wide settings',
    baseline: false,
  },
  {
    key: PERMISSION_KEYS.SETTINGS_UPDATE,
    description: 'Update system-wide settings',
    baseline: false,
  },
  {
    key: PERMISSION_KEYS.JOBS_READ,
    description: 'View redacted failed notification jobs',
    baseline: false,
  },
  {
    key: PERMISSION_KEYS.JOBS_RETRY,
    description: 'Retry failed notification jobs',
    baseline: false,
  },
];

export const ALL_PERMISSION_KEYS: readonly PermissionKey[] = PERMISSION_CATALOG.map(
  (permission) => permission.key,
);

export const BASELINE_PERMISSION_KEYS: readonly PermissionKey[] = PERMISSION_CATALOG.filter(
  (permission) => permission.baseline,
).map((permission) => permission.key);

export const SUPER_ADMIN_ROLE = 'super_admin';
export const MEMBER_ROLE = 'member';
