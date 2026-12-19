import type { ActivityItem } from './activity.type';
import type { NotificationItem } from './notification.type';
import type { ProjectRole, ProjectStatus } from './project.type';
import type { TaskPriority, TaskStatus } from './task.type';

export interface DashboardStats {
  totalProjects: number;
  openTasks: number;
  completedThisWeek: number;
  overdueTasks: number;
  unreadNotifications: number;
}

export interface DashboardStatusSlice {
  label: string;
  value: number;
}

export interface DashboardCompletionPoint {
  date: string;
  completed: number;
  created: number;
}

export interface DashboardRecentProject {
  id: string;
  name: string;
  status: ProjectStatus;
  updatedAt: string;
  viewerRole: ProjectRole;
}

export interface DashboardRecentTask {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  projectId: string;
  projectName: string;
  dueDate: string | null;
  updatedAt: string;
}

export interface DashboardSummary {
  stats: DashboardStats;
  charts: {
    statusDistribution: DashboardStatusSlice[];
    completionTrend: DashboardCompletionPoint[];
  };
  recentProjects: DashboardRecentProject[];
  recentTasks: DashboardRecentTask[];
  recentActivity: ActivityItem[];
  recentNotifications: NotificationItem[];
}
