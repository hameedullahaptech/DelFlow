'use client';

import Link from 'next/link';
import {
  ArrowUpRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  CircleDot,
  FolderKanban,
  ListTodo,
  UserCircle,
} from 'lucide-react';
import { ActivityTimeline } from '@/components/activity/activity-timeline';
import { BarChart } from '@/components/charts/bar-chart';
import { LineChart } from '@/components/charts/line-chart';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorAlert } from '@/components/ui/error-alert';
import { Skeleton } from '@/components/ui/skeleton';
import { useDashboardSummary } from '@/hooks/use-dashboard';
import { errorMessage } from '@/lib/errors';
import { absoluteTime, label, notificationActionHref, relativeTime } from '@/lib/format';
import type { DashboardStats } from '@/types/dashboard.type';

const statCards: Array<{
  key: keyof DashboardStats;
  title: string;
  icon: typeof Bell;
}> = [
  { key: 'totalProjects', title: 'Total projects', icon: FolderKanban },
  { key: 'openTasks', title: 'Open tasks', icon: ListTodo },
  { key: 'completedThisWeek', title: 'Completed this week', icon: CheckCircle2 },
  { key: 'overdueTasks', title: 'Overdue tasks', icon: CalendarClock },
  { key: 'unreadNotifications', title: 'Unread notifications', icon: Bell },
];

export function DashboardView() {
  const summary = useDashboardSummary();

  if (summary.isPending) {
    return (
      <div id="main-content" className="space-y-6" aria-busy="true" aria-label="Loading overview">
        <Skeleton className="h-10 w-64" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {statCards.map((card) => (
            <Skeleton key={card.key} className="h-28 w-full" />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  if (summary.isError || !summary.data) {
    return (
      <div id="main-content" className="space-y-6">
        <h1 className="text-3xl font-semibold tracking-tight">Overview</h1>
        <ErrorAlert
          message={errorMessage(summary.error, 'Unable to load the dashboard summary.')}
          onRetry={() => void summary.refetch()}
        />
      </div>
    );
  }

  const { stats, charts, recentProjects, recentTasks, recentActivity, recentNotifications } =
    summary.data;

  return (
    <div id="main-content" className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Phase 3</p>
          <h1 className="text-3xl font-semibold tracking-tight">Overview</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            A live view of projects, tasks, notifications, and team activity across your workspace.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link href="/projects">
              <FolderKanban className="h-4 w-4" aria-hidden="true" />
              View projects
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/notifications">
              <Bell className="h-4 w-4" aria-hidden="true" />
              Notifications
            </Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/profile">
              <UserCircle className="h-4 w-4" aria-hidden="true" />
              Profile
            </Link>
          </Button>
        </div>
      </header>

      <section
        aria-label="Workspace statistics"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.key} data-testid={`stat-${card.key}`}>
              <CardContent className="flex items-start justify-between gap-3 p-5">
                <div>
                  <p className="text-2xl font-semibold tracking-tight">{stats[card.key]}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{card.title}</p>
                </div>
                <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              </CardContent>
            </Card>
          );
        })}
      </section>

      <section className="grid gap-6 lg:grid-cols-2" aria-label="Dashboard charts">
        <Card>
          <CardHeader>
            <CardTitle>Task status distribution</CardTitle>
            <CardDescription>Current tasks grouped by workflow status</CardDescription>
          </CardHeader>
          <CardContent>
            <BarChart
              data={charts.statusDistribution}
              ariaLabel="Task status distribution bar chart"
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Completion trend</CardTitle>
            <CardDescription>Tasks created and completed over time</CardDescription>
          </CardHeader>
          <CardContent>
            <LineChart data={charts.completionTrend} ariaLabel="Task completion trend line chart" />
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-6 xl:grid-cols-2" aria-label="Recent work">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Recent projects</CardTitle>
              <CardDescription>Projects you can access</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/projects">
                All projects
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {recentProjects.length === 0 ? (
              <EmptyState title="No projects yet" description="Create a project to get started." />
            ) : (
              <ul className="space-y-3" aria-label="Recent projects">
                {recentProjects.map((project) => (
                  <li
                    key={project.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/projects/${project.id}`}
                        className="text-sm font-medium hover:underline"
                      >
                        {project.name}
                      </Link>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Updated {relativeTime(project.updatedAt)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Badge variant={project.status === 'active' ? 'success' : 'secondary'}>
                        {project.status}
                      </Badge>
                      <Badge variant="outline">{project.viewerRole}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent tasks</CardTitle>
            <CardDescription>Tasks with the latest updates</CardDescription>
          </CardHeader>
          <CardContent>
            {recentTasks.length === 0 ? (
              <EmptyState
                title="No tasks yet"
                description="Tasks will appear as your team creates them."
              />
            ) : (
              <ul className="space-y-3" aria-label="Recent tasks">
                {recentTasks.map((task) => (
                  <li key={task.id} className="rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link
                        href={`/projects/${task.projectId}/tasks/${task.id}`}
                        className="text-sm font-medium hover:underline"
                      >
                        {task.title}
                      </Link>
                      <Badge variant={task.priority === 'urgent' ? 'destructive' : 'secondary'}>
                        {label(task.priority)}
                      </Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>{task.projectName}</span>
                      <Badge variant="outline">{label(task.status)}</Badge>
                      {task.dueDate ? (
                        <time dateTime={task.dueDate}>Due {absoluteTime(task.dueDate)}</time>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-6 xl:grid-cols-2" aria-label="Updates">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Notifications</CardTitle>
              <CardDescription>Latest messages addressed to you</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/notifications">View all</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {recentNotifications.length === 0 ? (
              <EmptyState
                title="No notifications"
                description="Team events that mention you will appear here."
              />
            ) : (
              <ul className="space-y-3" aria-label="Recent notifications">
                {recentNotifications.map((notification) => (
                  <li
                    key={notification.id}
                    className={`rounded-lg border p-3 ${notification.isRead ? 'bg-card' : 'bg-primary/5'}`}
                  >
                    <Link
                      href={notificationActionHref(notification.payload.actionUrl)}
                      className="text-sm font-medium hover:underline"
                    >
                      {notification.payload.title}
                    </Link>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {notification.payload.message}
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {relativeTime(notification.createdAt)} · {label(notification.type)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Activity</CardTitle>
            <CardDescription>Recent changes across your workspace</CardDescription>
          </CardHeader>
          <CardContent>
            <ActivityTimeline
              items={recentActivity}
              emptyDescription="Project and task changes will appear here."
            />
          </CardContent>
        </Card>
      </section>

      <section aria-label="Quick actions">
        <Card>
          <CardHeader>
            <CardTitle>Quick actions</CardTitle>
            <CardDescription>Jump back into the workspace</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Button asChild variant="outline" size="sm">
              <Link href="/projects">
                <FolderKanban className="h-4 w-4" aria-hidden="true" />
                Browse projects
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/notifications">
                <CircleDot className="h-4 w-4" aria-hidden="true" />
                Open notification center
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/profile">
                <UserCircle className="h-4 w-4" aria-hidden="true" />
                Edit your profile
              </Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
