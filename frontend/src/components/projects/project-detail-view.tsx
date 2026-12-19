'use client';

import { useMemo, useState, type FormEvent, type DragEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Plus, Search } from 'lucide-react';
import { ActivityTimeline } from '@/components/activity/activity-timeline';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorAlert } from '@/components/ui/error-alert';
import { FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/hooks/use-auth';
import { useProjectActivity } from '@/hooks/use-activity';
import {
  useAddProjectMember,
  useChangeProjectMemberRole,
  useCreateTask,
  useDeleteProject,
  useDeleteTask,
  useMoveTaskStatus,
  useProject,
  useProjectMembers,
  useProjectTasks,
  useRemoveProjectMember,
  useUpdateProject,
  useUpdateTaskStatus,
} from '@/hooks/use-projects';
import { useProjectTaskSearch } from '@/hooks/use-search';
import { useToast } from '@/hooks/use-toast';
import { useUsers } from '@/hooks/use-users';
import { errorMessage } from '@/lib/errors';
import { createTaskSchema } from '@/schemas/phase2.schema';
import type { ProjectMember, ProjectRole } from '@/types/project.type';
import type {
  CreateTaskInput,
  ListTasksQuery,
  Task,
  TaskPriority,
  TaskStatus,
} from '@/types/task.type';

const STATUSES: TaskStatus[] = ['todo', 'in_progress', 'in_review', 'done'];
const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'urgent'];
const ASSIGNABLE_ROLES: ProjectRole[] = ['contributor', 'viewer'];

const TASK_QUERY: ListTasksQuery = {
  page: 1,
  pageSize: 20,
  status: 'all',
  priority: 'all',
  assigneeId: '',
  search: '',
  sort: 'updatedAt',
  order: 'desc',
};

function label(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function TaskCard({
  task,
  projectId,
  members,
  canUpdate,
}: {
  task: Task;
  projectId: string;
  members: ProjectMember[];
  canUpdate: boolean;
}) {
  const changeStatus = useUpdateTaskStatus(task.id, projectId);
  const { notify } = useToast();
  const assignee = members.find((member) => member.userId === task.assigneeId);

  async function onChange(status: TaskStatus) {
    try {
      await changeStatus.mutateAsync(status);
    } catch (error) {
      notify({
        title: 'Status update failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  return (
    <Card
      className={canUpdate ? 'cursor-grab shadow-none' : 'shadow-none'}
      draggable={canUpdate}
      onDragStart={(event: DragEvent<HTMLDivElement>) => {
        if (!canUpdate) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.setData('text/plain', task.id);
        event.dataTransfer.effectAllowed = 'move';
      }}
    >
      <CardContent className="space-y-3 p-4">
        <Link
          className="font-medium hover:underline"
          href={`/projects/${projectId}/tasks/${task.id}`}
        >
          {task.title}
        </Link>
        <div className="flex flex-wrap gap-2">
          <Badge variant={task.priority === 'urgent' ? 'destructive' : 'secondary'}>
            {label(task.priority)}
          </Badge>
          {assignee ? <Badge variant="outline">{assignee.firstName}</Badge> : null}
        </div>
        {canUpdate ? (
          <Select
            aria-label={`Status for ${task.title}`}
            value={task.status}
            disabled={changeStatus.isPending}
            onChange={(event) => void onChange(event.target.value as TaskStatus)}
          >
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {label(status)}
              </option>
            ))}
          </Select>
        ) : (
          <Badge>{label(task.status)}</Badge>
        )}
      </CardContent>
    </Card>
  );
}

export function ProjectDetailView({ projectId }: { projectId: string }) {
  const router = useRouter();
  const { can } = useAuth();
  const { notify } = useToast();
  const project = useProject(projectId);
  const members = useProjectMembers(projectId);
  const [taskQuery, setTaskQuery] = useState<ListTasksQuery>(TASK_QUERY);
  const [searchDraft, setSearchDraft] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [view, setView] = useState<'list' | 'board'>('list');
  const tasks = useProjectTasks(projectId, taskQuery);
  const searchResults = useProjectTaskSearch(
    projectId,
    { q: appliedSearch, type: 'task', page: taskQuery.page, limit: taskQuery.pageSize },
    appliedSearch.trim().length > 0,
  );
  const activity = useProjectActivity(projectId, 1, 20);
  const users = useUsers({ page: 1, pageSize: 100, search: '', isActive: 'true' });
  const updateProject = useUpdateProject(projectId);
  const deleteProject = useDeleteProject();
  const addMember = useAddProjectMember(projectId);
  const changeRole = useChangeProjectMemberRole(projectId);
  const removeMember = useRemoveProjectMember(projectId);
  const createTask = useCreateTask(projectId);
  const deleteTask = useDeleteTask(projectId);
  const moveTaskStatus = useMoveTaskStatus(projectId);

  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [taskForm, setTaskForm] = useState<CreateTaskInput>({
    title: '',
    description: '',
    status: 'todo',
    priority: 'medium',
    assigneeId: null,
    dueDate: undefined,
  });
  const [memberForm, setMemberForm] = useState<{ userId: string; role: ProjectRole }>({
    userId: '',
    role: 'contributor',
  });
  const [removeTarget, setRemoveTarget] = useState<ProjectMember | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const role = project.data?.viewerRole;
  const canManage = can('projects:update') && (role === 'owner' || role === 'manager');
  const isOwner = role === 'owner';
  const canWrite =
    can('tasks:create') && (role === 'owner' || role === 'manager' || role === 'contributor');
  const itemList = useMemo(() => {
    if (!appliedSearch.trim()) return tasks.data?.items ?? [];
    const ids = new Set((searchResults.data?.tasks ?? []).map((t) => t.id));
    return (tasks.data?.items ?? []).filter((task) => ids.has(task.id));
  }, [appliedSearch, searchResults.data?.tasks, tasks.data?.items]);
  const totalCount = appliedSearch.trim()
    ? (searchResults.data?.tasks.length ?? 0)
    : (tasks.data?.meta.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / taskQuery.pageSize));

  async function submitTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = createTaskSchema.safeParse(taskForm);
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Invalid task');
      return;
    }
    try {
      await createTask.mutateAsync(parsed.data);
      notify({ title: 'Task created', variant: 'success' });
      setCreateTaskOpen(false);
      setTaskForm({
        title: '',
        description: '',
        status: 'todo',
        priority: 'medium',
        assigneeId: null,
      });
    } catch (error) {
      notify({
        title: 'Create failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function submitMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!memberForm.userId) return;
    try {
      await addMember.mutateAsync(memberForm);
      notify({ title: 'Member added', variant: 'success' });
      setMemberForm({ userId: '', role: 'contributor' });
    } catch (error) {
      notify({
        title: 'Add failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function confirmRemoveMember() {
    if (!removeTarget) return;
    try {
      await removeMember.mutateAsync(removeTarget.userId);
      notify({ title: 'Member removed', variant: 'success' });
      setRemoveTarget(null);
    } catch (error) {
      notify({
        title: 'Removal failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function confirmDeleteProject() {
    try {
      await deleteProject.mutateAsync(projectId);
      notify({ title: 'Project deleted', variant: 'success' });
      setDeleteOpen(false);
      router.push('/projects');
    } catch (error) {
      notify({
        title: 'Delete failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function confirmDeleteTask(task: Task) {
    try {
      await deleteTask.mutateAsync(task.id);
      notify({ title: 'Task deleted', variant: 'success' });
    } catch (error) {
      notify({
        title: 'Delete failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function moveTask(event: DragEvent<HTMLElement>, status: TaskStatus) {
    event.preventDefault();
    const taskId = event.dataTransfer.getData('text/plain');
    if (!taskId || !canWrite || !can('tasks:update')) return;
    try {
      await moveTaskStatus.mutateAsync({ taskId, status });
      notify({
        title: 'Task moved',
        description: `Status set to ${label(status)}`,
        variant: 'success',
      });
    } catch (error) {
      notify({
        title: 'Status update failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  if (project.isPending) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading project">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (project.isError || !project.data) {
    return (
      <ErrorAlert
        message={errorMessage(project.error, 'Unable to load this project.')}
        onRetry={() => void project.refetch()}
      />
    );
  }

  const current = project.data;
  const availableUsers = users.data?.items ?? [];

  return (
    <div id="main-content" className="space-y-6">
      <header className="space-y-3">
        <Button asChild variant="ghost" size="sm">
          <Link href="/projects">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            All projects
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-semibold tracking-tight">{current.name}</h1>
              <Badge variant={current.status === 'active' ? 'success' : 'secondary'}>
                {current.status}
              </Badge>
              <Badge variant="outline">Your role: {role}</Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {current.description ?? 'No description provided.'}
            </p>
          </div>
          {canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() =>
                  updateProject
                    .mutateAsync({ status: current.status === 'active' ? 'archived' : 'active' })
                    .then(() => notify({ title: 'Project status updated', variant: 'success' }))
                    .catch((error: unknown) =>
                      notify({
                        title: 'Action failed',
                        description: errorMessage(error, 'Please try again.'),
                        variant: 'error',
                      }),
                    )
                }
              >
                {current.status === 'active' ? 'Archive' : 'Restore'}
              </Button>
              {can('projects:delete') ? (
                <Button variant="destructive" onClick={() => setDeleteOpen(true)}>
                  Delete
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Tasks</CardTitle>
              <CardDescription>{tasks.data?.meta.total ?? 0} tasks in this project</CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Select
                aria-label="Task view"
                value={view}
                onChange={(event) => setView(event.target.value as 'list' | 'board')}
                className="w-32"
              >
                <option value="list">List</option>
                <option value="board">Kanban</option>
              </Select>
              {canWrite ? (
                <Button
                  onClick={() => {
                    setFormError(null);
                    setCreateTaskOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New task
                </Button>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <form
                role="search"
                className="sm:col-span-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const next = searchDraft.trim();
                  setAppliedSearch(next);
                  setTaskQuery((currentQuery) => ({
                    ...currentQuery,
                    search: next,
                    page: 1,
                  }));
                }}
              >
                <FormField id="task-search" label="Search tasks">
                  <div className="flex gap-2">
                    <Input
                      id="task-search"
                      value={searchDraft}
                      placeholder="Title or description"
                      onChange={(event) => {
                        const value = event.target.value;
                        setSearchDraft(value);
                        if (!value.trim()) setAppliedSearch('');
                      }}
                    />
                    <Button type="submit" variant="outline" aria-label="Submit task search">
                      <Search className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </FormField>
              </form>
              <div className="space-y-2">
                <label htmlFor="task-status-filter" className="text-sm font-medium">
                  Status
                </label>
                <Select
                  id="task-status-filter"
                  value={taskQuery.status}
                  onChange={(event) =>
                    setTaskQuery((currentQuery) => ({
                      ...currentQuery,
                      status: event.target.value as ListTasksQuery['status'],
                      page: 1,
                    }))
                  }
                >
                  <option value="all">All</option>
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {label(status)}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <label htmlFor="task-priority-filter" className="text-sm font-medium">
                  Priority
                </label>
                <Select
                  id="task-priority-filter"
                  value={taskQuery.priority}
                  onChange={(event) =>
                    setTaskQuery((currentQuery) => ({
                      ...currentQuery,
                      priority: event.target.value as ListTasksQuery['priority'],
                      page: 1,
                    }))
                  }
                >
                  <option value="all">All</option>
                  {PRIORITIES.map((priority) => (
                    <option key={priority} value={priority}>
                      {label(priority)}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <label htmlFor="task-assignee-filter" className="text-sm font-medium">
                  Assignee
                </label>
                <Select
                  id="task-assignee-filter"
                  value={taskQuery.assigneeId}
                  onChange={(event) =>
                    setTaskQuery((currentQuery) => ({
                      ...currentQuery,
                      assigneeId: event.target.value,
                      page: 1,
                    }))
                  }
                >
                  <option value="">Anyone</option>
                  {members.data?.map((member) => (
                    <option key={member.userId} value={member.userId}>
                      {member.firstName} {member.lastName}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-2">
                <label htmlFor="task-due-after" className="text-sm font-medium">
                  Due after
                </label>
                <Input
                  id="task-due-after"
                  type="date"
                  value={taskQuery.dueAfter ?? ''}
                  onChange={(event) =>
                    setTaskQuery((currentQuery) => ({
                      ...currentQuery,
                      dueAfter: event.target.value || undefined,
                      page: 1,
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="task-due-before" className="text-sm font-medium">
                  Due before
                </label>
                <Input
                  id="task-due-before"
                  type="date"
                  value={taskQuery.dueBefore ?? ''}
                  onChange={(event) =>
                    setTaskQuery((currentQuery) => ({
                      ...currentQuery,
                      dueBefore: event.target.value || undefined,
                      page: 1,
                    }))
                  }
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="task-sort" className="text-sm font-medium">
                  Sort by
                </label>
                <Select
                  id="task-sort"
                  value={taskQuery.sort}
                  onChange={(event) =>
                    setTaskQuery((currentQuery) => ({
                      ...currentQuery,
                      sort: event.target.value as ListTasksQuery['sort'],
                      page: 1,
                    }))
                  }
                >
                  <option value="updatedAt">Updated</option>
                  <option value="createdAt">Created</option>
                  <option value="dueDate">Due date</option>
                  <option value="priority">Priority</option>
                  <option value="status">Status</option>
                </Select>
              </div>
              <div className="space-y-2">
                <label htmlFor="task-order" className="text-sm font-medium">
                  Order
                </label>
                <Select
                  id="task-order"
                  value={taskQuery.order}
                  onChange={(event) =>
                    setTaskQuery((currentQuery) => ({
                      ...currentQuery,
                      order: event.target.value as ListTasksQuery['order'],
                      page: 1,
                    }))
                  }
                >
                  <option value="desc">Descending</option>
                  <option value="asc">Ascending</option>
                </Select>
              </div>
            </div>

            {tasks.isError ? (
              <ErrorAlert
                message={errorMessage(tasks.error, 'Unable to load tasks.')}
                onRetry={() => void tasks.refetch()}
              />
            ) : null}
            {appliedSearch.trim() && searchResults.isError ? (
              <ErrorAlert
                message={errorMessage(searchResults.error, 'Unable to search tasks.')}
                onRetry={() => void searchResults.refetch()}
              />
            ) : null}
            {tasks.data && itemList.length === 0 ? (
              <EmptyState title="No tasks" description="Create a task or adjust your filters." />
            ) : null}

            {view === 'list' && itemList.length > 0 ? (
              <Table aria-label="Tasks">
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Title</TableHead>
                    <TableHead scope="col">Status</TableHead>
                    <TableHead scope="col">Priority</TableHead>
                    <TableHead scope="col">Assignee</TableHead>
                    <TableHead scope="col" className="text-right">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {itemList.map((task) => (
                    <TableRow key={task.id}>
                      <TableCell className="font-medium">
                        <Link
                          href={`/projects/${projectId}/tasks/${task.id}`}
                          className="hover:underline"
                        >
                          {task.title}
                        </Link>
                      </TableCell>
                      <TableCell>{label(task.status)}</TableCell>
                      <TableCell>
                        <Badge variant={task.priority === 'urgent' ? 'destructive' : 'secondary'}>
                          {label(task.priority)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {members.data?.find((member) => member.userId === task.assigneeId)
                          ?.firstName ?? 'Unassigned'}
                      </TableCell>
                      <TableCell className="text-right">
                        {can('tasks:delete') ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void confirmDeleteTask(task)}
                          >
                            Delete
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : null}

            {view === 'board' && itemList.length > 0 ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {STATUSES.map((status) => (
                  <section
                    key={status}
                    aria-label={`${label(status)} tasks`}
                    className="space-y-3 rounded-lg p-2"
                    onDragOver={(event) => {
                      if (canWrite && can('tasks:update')) event.preventDefault();
                    }}
                    onDrop={(event) => void moveTask(event, status)}
                  >
                    <h3 className="text-sm font-semibold">{label(status)}</h3>
                    {itemList
                      .filter((task) => task.status === status)
                      .map((task) => (
                        <TaskCard
                          key={task.id}
                          task={task}
                          projectId={projectId}
                          members={members.data ?? []}
                          canUpdate={canWrite && can('tasks:update')}
                        />
                      ))}
                  </section>
                ))}
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-4 border-t pt-4">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                Page {taskQuery.page} of {totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={taskQuery.page <= 1 || tasks.isFetching}
                  onClick={() =>
                    setTaskQuery((currentQuery) => ({
                      ...currentQuery,
                      page: Math.max(1, currentQuery.page - 1),
                    }))
                  }
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Next task page"
                  disabled={taskQuery.page >= totalPages || tasks.isFetching}
                  onClick={() =>
                    setTaskQuery((currentQuery) => ({
                      ...currentQuery,
                      page: currentQuery.page + 1,
                    }))
                  }
                >
                  Next
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Members</CardTitle>
            <CardDescription>{members.data?.length ?? 0} project members</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {canManage ? (
              <form className="space-y-3" onSubmit={(event) => void submitMember(event)}>
                <FormField id="member-user" label="Add a user">
                  <Select
                    id="member-user"
                    value={memberForm.userId}
                    onChange={(event) =>
                      setMemberForm((current) => ({ ...current, userId: event.target.value }))
                    }
                  >
                    <option value="">Select an active user</option>
                    {availableUsers.map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.firstName} {user.lastName} ({user.email})
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField id="member-role" label="Project role">
                  <Select
                    id="member-role"
                    value={memberForm.role}
                    onChange={(event) =>
                      setMemberForm((current) => ({
                        ...current,
                        role: event.target.value as ProjectRole,
                      }))
                    }
                  >
                    {(isOwner
                      ? (['owner', 'manager', ...ASSIGNABLE_ROLES] as ProjectRole[])
                      : ASSIGNABLE_ROLES
                    ).map((itemRole) => (
                      <option key={itemRole} value={itemRole}>
                        {label(itemRole)}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <Button type="submit" disabled={!memberForm.userId || addMember.isPending}>
                  Add member
                </Button>
              </form>
            ) : null}

            {members.isPending ? (
              <Skeleton className="h-24 w-full" aria-label="Loading members" />
            ) : null}
            {members.isError ? (
              <ErrorAlert
                message={errorMessage(members.error, 'Unable to load members.')}
                onRetry={() => void members.refetch()}
              />
            ) : null}
            {members.data && members.data.length === 0 ? (
              <EmptyState title="No members" description="Add a member to begin collaborating." />
            ) : null}

            <div className="space-y-3">
              {members.data?.map((member) => (
                <div
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 last:border-0"
                >
                  <div>
                    <p className="text-sm font-medium">
                      {member.firstName} {member.lastName}
                    </p>
                    <p className="text-xs text-muted-foreground">{member.email}</p>
                  </div>
                  {canManage && isOwner && member.userId !== current.ownerId ? (
                    <div className="flex gap-2">
                      <Select
                        aria-label={`Role for ${member.email}`}
                        value={member.role}
                        onChange={(event) =>
                          changeRole
                            .mutateAsync({
                              userId: member.userId,
                              role: event.target.value as ProjectRole,
                            })
                            .catch((error: unknown) =>
                              notify({
                                title: 'Role change failed',
                                description: errorMessage(error, 'Please try again.'),
                                variant: 'error',
                              }),
                            )
                        }
                      >
                        <option value="owner">Owner</option>
                        <option value="manager">Manager</option>
                        <option value="contributor">Contributor</option>
                        <option value="viewer">Viewer</option>
                      </Select>
                      <Button variant="ghost" size="sm" onClick={() => setRemoveTarget(member)}>
                        Remove
                      </Button>
                    </div>
                  ) : (
                    <Badge variant="outline">{member.role}</Badge>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="h-fit">
        <CardHeader>
          <CardTitle>Project activity</CardTitle>
          <CardDescription>Recent changes recorded for this project</CardDescription>
        </CardHeader>
        <CardContent>
          <ActivityTimeline
            items={activity.data?.items ?? []}
            isPending={activity.isPending}
            isError={activity.isError}
            message={errorMessage(activity.error, 'Unable to load project activity.')}
            onRetry={() => void activity.refetch()}
            emptyDescription="Task and project changes will appear here."
          />
        </CardContent>
      </Card>

      <Dialog
        open={createTaskOpen}
        onClose={() => setCreateTaskOpen(false)}
        title="Create task"
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setCreateTaskOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-task-form" disabled={createTask.isPending}>
              {createTask.isPending ? 'Creating…' : 'Create task'}
            </Button>
          </>
        }
      >
        <form
          id="create-task-form"
          className="space-y-4"
          onSubmit={(event) => void submitTask(event)}
        >
          <FormField id="task-title" label="Title" required error={formError ?? undefined}>
            <Input
              id="task-title"
              value={taskForm.title}
              maxLength={255}
              onChange={(event) =>
                setTaskForm((current) => ({ ...current, title: event.target.value }))
              }
            />
          </FormField>
          <FormField id="task-description" label="Description">
            <textarea
              id="task-description"
              className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={taskForm.description ?? ''}
              onChange={(event) =>
                setTaskForm((current) => ({ ...current, description: event.target.value }))
              }
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="task-status" label="Status">
              <Select
                id="task-status"
                value={taskForm.status ?? 'todo'}
                onChange={(event) =>
                  setTaskForm((current) => ({
                    ...current,
                    status: event.target.value as TaskStatus,
                  }))
                }
              >
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {label(status)}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="task-priority" label="Priority">
              <Select
                id="task-priority"
                value={taskForm.priority ?? 'medium'}
                onChange={(event) =>
                  setTaskForm((current) => ({
                    ...current,
                    priority: event.target.value as TaskPriority,
                  }))
                }
              >
                {PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {label(priority)}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="task-assignee" label="Assignee">
              <Select
                id="task-assignee"
                value={taskForm.assigneeId ?? ''}
                onChange={(event) =>
                  setTaskForm((current) => ({ ...current, assigneeId: event.target.value || null }))
                }
              >
                <option value="">Unassigned</option>
                {members.data?.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.firstName} {member.lastName}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="task-due-date" label="Due date">
              <Input
                id="task-due-date"
                type="date"
                value={taskForm.dueDate ?? ''}
                onChange={(event) =>
                  setTaskForm((current) => ({
                    ...current,
                    dueDate: event.target.value || undefined,
                  }))
                }
              />
            </FormField>
          </div>
        </form>
      </Dialog>

      <ConfirmationDialog
        open={Boolean(removeTarget)}
        title="Remove member?"
        description={`${removeTarget?.firstName ?? ''} ${removeTarget?.lastName ?? ''} will lose access to this project.`}
        confirmLabel="Remove member"
        pending={removeMember.isPending}
        onConfirm={() => void confirmRemoveMember()}
        onCancel={() => setRemoveTarget(null)}
      />

      <ConfirmationDialog
        open={deleteOpen}
        title="Delete this project?"
        description={`${current.name} and its task records will be soft-deleted.`}
        confirmLabel="Delete project"
        pending={deleteProject.isPending}
        onConfirm={() => void confirmDeleteProject()}
        onCancel={() => setDeleteOpen(false)}
      />
    </div>
  );
}
