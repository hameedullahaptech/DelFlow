'use client';

import { useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Plus, Search } from 'lucide-react';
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
import {
  useCreateProject,
  useDeleteProject,
  useProjects,
  useUpdateProject,
} from '@/hooks/use-projects';
import { useGlobalSearch } from '@/hooks/use-search';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/errors';
import { createProjectSchema } from '@/schemas/phase2.schema';
import type { CreateProjectInput, ListProjectsQuery, Project } from '@/types/project.type';

const DEFAULT_QUERY: ListProjectsQuery = {
  page: 1,
  pageSize: 20,
  status: 'all',
  search: '',
  sort: 'updatedAt',
  order: 'desc',
};

function validate(input: CreateProjectInput): string | null {
  const parsed = createProjectSchema.safeParse(input);
  if (parsed.success) return null;
  return parsed.error.issues[0]?.message ?? 'Invalid project details';
}

export function ProjectsView() {
  const { can } = useAuth();
  const { notify } = useToast();
  const [query, setQuery] = useState<ListProjectsQuery>(DEFAULT_QUERY);
  const [searchDraft, setSearchDraft] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Project | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [createForm, setCreateForm] = useState<CreateProjectInput>({ name: '', description: '' });
  const [editForm, setEditForm] = useState({ name: '', description: '' });
  const [formError, setFormError] = useState<string | null>(null);

  const projects = useProjects(query);
  const searchQuery = useMemo(
    () => ({ q: appliedSearch, type: 'project' as const, page: 1, limit: 50 }),
    [appliedSearch],
  );
  const searchResults = useGlobalSearch(
    searchQuery,
    appliedSearch.trim().length > 0 && can('search:read'),
  );
  const create = useCreateProject();
  const update = useUpdateProject(editTarget?.id ?? '');
  const remove = useDeleteProject();
  const visibleItems = useMemo(() => {
    const current = projects.data?.items ?? [];
    if (!appliedSearch.trim() || !searchResults.data || searchResults.isError) return current;
    const ids = new Set(searchResults.data.projects.map((project) => project.id));
    return current.filter((project) => ids.has(project.id));
  }, [appliedSearch, projects.data, searchResults.data, searchResults.isError]);
  const totalPages = Math.max(1, Math.ceil((projects.data?.meta.total ?? 0) / query.pageSize));

  function openCreate() {
    setCreateForm({ name: '', description: '' });
    setFormError(null);
    setCreateOpen(true);
  }

  function openEdit(project: Project) {
    setEditTarget(project);
    setEditForm({ name: project.name, description: project.description ?? '' });
    setFormError(null);
  }

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = validate(createForm);
    if (invalid) {
      setFormError(invalid);
      return;
    }
    try {
      await create.mutateAsync(createForm);
      notify({ title: 'Project created', description: createForm.name, variant: 'success' });
      setCreateOpen(false);
    } catch (error) {
      notify({
        title: 'Create failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const invalid = validate({ name: editForm.name, description: editForm.description });
    if (invalid) {
      setFormError(invalid);
      return;
    }
    try {
      await update.mutateAsync({
        name: editForm.name,
        description: editForm.description.trim() || null,
      });
      notify({ title: 'Project updated', variant: 'success' });
      setEditTarget(null);
    } catch (error) {
      notify({
        title: 'Update failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function toggleArchive(project: Project) {
    try {
      await update.mutateAsync({ status: project.status === 'active' ? 'archived' : 'active' });
      notify({
        title: project.status === 'active' ? 'Project archived' : 'Project restored',
        variant: 'success',
      });
    } catch (error) {
      notify({
        title: 'Action failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await remove.mutateAsync(deleteTarget.id);
      notify({ title: 'Project deleted', description: deleteTarget.name, variant: 'success' });
      setDeleteTarget(null);
    } catch (error) {
      notify({
        title: 'Delete failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  return (
    <div id="main-content" className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Workspaces, membership, and tasks scoped to your projects.
          </p>
        </div>
        {can('projects:create') ? (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create project
          </Button>
        ) : null}
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Your projects</CardTitle>
          <CardDescription>{projects.data?.meta.total ?? 0} matching projects</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <form
              role="search"
              className="flex-1"
              onSubmit={(event) => {
                event.preventDefault();
                const next = searchDraft.trim();
                setAppliedSearch(next);
                setQuery((current) => ({ ...current, search: next, page: 1 }));
              }}
            >
              <FormField id="projects-search" label="Search projects">
                <div className="flex gap-2">
                  <Input
                    id="projects-search"
                    value={searchDraft}
                    placeholder="Name or description"
                    onChange={(event) => setSearchDraft(event.target.value)}
                  />
                  <Button type="submit" variant="outline" aria-label="Submit search">
                    <Search className="h-4 w-4" aria-hidden="true" />
                    Search
                  </Button>
                </div>
              </FormField>
            </form>
            <div className="space-y-2 sm:w-48">
              <label htmlFor="projects-status" className="text-sm font-medium">
                Status
              </label>
              <Select
                id="projects-status"
                value={query.status}
                onChange={(event) =>
                  setQuery((current) => ({
                    ...current,
                    status: event.target.value as ListProjectsQuery['status'],
                    page: 1,
                  }))
                }
              >
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </Select>
            </div>
          </div>

          {projects.isPending ? (
            <div className="space-y-2" aria-busy="true" aria-label="Loading projects">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : null}
          {projects.isError ? (
            <ErrorAlert
              message={errorMessage(projects.error, 'Unable to load projects.')}
              onRetry={() => void projects.refetch()}
            />
          ) : null}
          {projects.data && visibleItems.length === 0 ? (
            <EmptyState
              title="No projects found"
              description="Create a project or adjust your filters."
            />
          ) : null}

          {visibleItems.length > 0 ? (
            <Table aria-label="Projects">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Project</TableHead>
                  <TableHead scope="col">Status</TableHead>
                  <TableHead scope="col">Your role</TableHead>
                  <TableHead scope="col">Updated</TableHead>
                  <TableHead scope="col" className="text-right">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleItems.map((project) => (
                  <TableRow key={project.id}>
                    <TableCell className="font-medium">
                      <Link className="hover:underline" href={`/projects/${project.id}`}>
                        {project.name}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {project.description ?? 'No description'}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge variant={project.status === 'active' ? 'success' : 'secondary'}>
                        {project.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{project.viewerRole}</TableCell>
                    <TableCell>{new Date(project.updatedAt).toLocaleDateString()}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/projects/${project.id}`}>Open</Link>
                        </Button>
                        {can('projects:update') ? (
                          <>
                            <Button variant="outline" size="sm" onClick={() => openEdit(project)}>
                              Edit
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void toggleArchive(project)}
                              disabled={update.isPending}
                            >
                              {project.status === 'active' ? 'Archive' : 'Restore'}
                            </Button>
                          </>
                        ) : null}
                        {can('projects:delete') ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteTarget(project)}
                          >
                            Delete
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : null}

          <div className="flex items-center justify-between gap-4 border-t pt-4">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              Page {query.page} of {totalPages} · {projects.data?.meta.total ?? 0} total
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={query.page <= 1 || projects.isFetching}
                onClick={() =>
                  setQuery((current) => ({ ...current, page: Math.max(1, current.page - 1) }))
                }
              >
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                aria-label="Next page"
                disabled={query.page >= totalPages || projects.isFetching}
                onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))}
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create project"
        description="You will be added as the project owner."
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-project-form" disabled={create.isPending}>
              {create.isPending ? 'Creating…' : 'Create project'}
            </Button>
          </>
        }
      >
        <form
          id="create-project-form"
          className="space-y-4"
          onSubmit={(event) => void submitCreate(event)}
        >
          <FormField id="create-project-name" label="Name" required error={formError ?? undefined}>
            <Input
              id="create-project-name"
              value={createForm.name}
              maxLength={200}
              onChange={(event) =>
                setCreateForm((current) => ({ ...current, name: event.target.value }))
              }
            />
          </FormField>
          <FormField id="create-project-description" label="Description">
            <textarea
              id="create-project-description"
              className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={createForm.description}
              maxLength={5000}
              onChange={(event) =>
                setCreateForm((current) => ({ ...current, description: event.target.value }))
              }
            />
          </FormField>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title="Edit project"
        footer={
          <>
            <Button type="button" variant="outline" onClick={() => setEditTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" form="edit-project-form" disabled={update.isPending}>
              {update.isPending ? 'Saving…' : 'Save changes'}
            </Button>
          </>
        }
      >
        <form
          id="edit-project-form"
          className="space-y-4"
          onSubmit={(event) => void submitEdit(event)}
        >
          <FormField id="edit-project-name" label="Name" required error={formError ?? undefined}>
            <Input
              id="edit-project-name"
              value={editForm.name}
              maxLength={200}
              onChange={(event) =>
                setEditForm((current) => ({ ...current, name: event.target.value }))
              }
            />
          </FormField>
          <FormField id="edit-project-description" label="Description">
            <textarea
              id="edit-project-description"
              className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              value={editForm.description}
              maxLength={5000}
              onChange={(event) =>
                setEditForm((current) => ({ ...current, description: event.target.value }))
              }
            />
          </FormField>
        </form>
      </Dialog>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete this project?"
        description={`${deleteTarget?.name ?? ''} and its task records will be soft-deleted.`}
        confirmLabel="Delete project"
        pending={remove.isPending}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
