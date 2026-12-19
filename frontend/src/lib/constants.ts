import type { ListUsersQuery } from '@/types/user.type';

export const APP_NAME = 'DelFlow';
export const APP_DESCRIPTION = 'Enterprise project and task management platform';

export const NAVIGATION = [
  { label: 'Overview', href: '/dashboard' },
  { label: 'Projects', href: '/projects' },
  { label: 'Users', href: '/users' },
  { label: 'Roles', href: '/roles' },
  { label: 'Settings', href: '/settings' },
  { label: 'Profile', href: '/profile' },
] as const;

export const DEFAULT_USERS_QUERY: ListUsersQuery = {
  page: 1,
  pageSize: 20,
  search: '',
  isActive: 'all',
};
