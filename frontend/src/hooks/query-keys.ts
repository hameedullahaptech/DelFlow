import type { ListNotificationsQuery } from '@/types/notification.type';
import type { ListProjectsQuery } from '@/types/project.type';
import type { ListTasksQuery } from '@/types/task.type';
import type { ListUsersQuery } from '@/types/user.type';
import type { ReportSummaryQuery } from '@/types/report.type';
import type { SearchQuery } from '@/types/search.type';

export const usersQueryKeys = {
  all: ['users'] as const,
  list: (query: ListUsersQuery) => ['users', 'list', query] as const,
  detail: (id: string) => ['users', 'detail', id] as const,
};

export const profileQueryKeys = {
  all: ['profile'] as const,
  me: ['profile', 'me'] as const,
};

export const rolesQueryKeys = {
  all: ['roles'] as const,
  list: ['roles', 'list'] as const,
  permissions: ['roles', 'permissions'] as const,
};

export const projectsQueryKeys = {
  all: ['projects'] as const,
  list: (query: ListProjectsQuery) => ['projects', 'list', query] as const,
  detail: (id: string) => ['projects', 'detail', id] as const,
  members: (id: string) => ['projects', 'members', id] as const,
  tasks: (projectId: string, query: ListTasksQuery) =>
    ['projects', 'tasks', projectId, query] as const,
};

export const tasksQueryKeys = {
  all: ['tasks'] as const,
  detail: (id: string) => ['tasks', 'detail', id] as const,
};

export const commentsQueryKeys = {
  all: ['comments'] as const,
  list: (taskId: string) => ['comments', 'list', taskId] as const,
};

export const attachmentsQueryKeys = {
  all: ['attachments'] as const,
  list: (taskId: string) => ['attachments', 'list', taskId] as const,
};

export const notificationsQueryKeys = {
  all: ['notifications'] as const,
  list: (query: ListNotificationsQuery) => ['notifications', 'list', query] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
};

export const activityQueryKeys = {
  all: ['activity'] as const,
  project: (projectId: string, page: number, pageSize: number) =>
    ['activity', 'project', projectId, { page, pageSize }] as const,
  task: (taskId: string, page: number, pageSize: number) =>
    ['activity', 'task', taskId, { page, pageSize }] as const,
};

export const dashboardQueryKeys = {
  all: ['dashboard'] as const,
  summary: ['dashboard', 'summary'] as const,
};

export const reportsQueryKeys = {
  all: ['reports'] as const,
  summary: (projectId: string, query: ReportSummaryQuery) =>
    ['reports', 'summary', projectId, query] as const,
  exportStatus: (jobId: string) => ['reports', 'export', jobId] as const,
};

export const searchQueryKeys = {
  all: ['search'] as const,
  global: (query: SearchQuery) => ['search', 'global', query] as const,
  project: (projectId: string, query: SearchQuery) =>
    ['search', 'project', projectId, query] as const,
  projectTasks: (projectId: string, query: SearchQuery) =>
    ['search', 'project-tasks', projectId, query] as const,
};

export const settingsQueryKeys = {
  all: ['settings'] as const,
  me: ['settings', 'me'] as const,
  system: ['settings', 'system'] as const,
};
