'use client';

import { useState, type FormEvent } from 'react';
import { Plus, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorAlert } from '@/components/ui/error-alert';
import { FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { useToast } from '@/hooks/use-toast';
import { useDeleteUser, useSetUserActive, useUsers } from '@/hooks/use-users';
import { DEFAULT_USERS_QUERY } from '@/lib/constants';
import { errorMessage } from '@/lib/errors';
import type { ListUsersQuery, User } from '@/types/user.type';
import { CreateUserDialog } from './create-user-dialog';
import { EditUserDialog } from './edit-user-dialog';

type PendingAction = { kind: 'deactivate' | 'reactivate' | 'delete'; user: User };

export function UsersView() {
  const { can } = useAuth();
  const { notify } = useToast();
  const [query, setQuery] = useState<ListUsersQuery>(DEFAULT_USERS_QUERY);
  const [searchDraft, setSearchDraft] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<User | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const users = useUsers(query);
  const setActive = useSetUserActive();
  const remove = useDeleteUser();

  const canUpdate = can('users:update');
  const canDelete = can('users:delete');
  const items = users.data?.items ?? [];
  const totalPages = Math.max(1, Math.ceil((users.data?.total ?? 0) / query.pageSize));

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery((current) => ({ ...current, search: searchDraft.trim(), page: 1 }));
  }

  async function confirmAction() {
    if (!pendingAction) return;
    try {
      if (pendingAction.kind === 'delete') {
        await remove.mutateAsync(pendingAction.user.id);
        notify({
          title: 'User deleted',
          description: pendingAction.user.email,
          variant: 'success',
        });
      } else {
        const isActive = pendingAction.kind === 'reactivate';
        await setActive.mutateAsync({ id: pendingAction.user.id, isActive });
        notify({
          title: isActive ? 'User reactivated' : 'User deactivated',
          description: pendingAction.user.email,
          variant: 'success',
        });
      }
      setPendingAction(null);
    } catch (error) {
      notify({
        title: 'Action failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  return (
    <div id="main-content" className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Users</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Search, review, and manage accounts. Authorization is enforced by the API.
          </p>
        </div>
        {can('users:create') ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create user
          </Button>
        ) : null}
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Accounts</CardTitle>
          <CardDescription>{users.data?.total ?? 0} matching users</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
            <form onSubmit={applySearch} className="flex-1" role="search">
              <FormField id="users-search" label="Search users">
                <div className="flex gap-2">
                  <Input
                    id="users-search"
                    placeholder="Name or email"
                    value={searchDraft}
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
              <Label htmlFor="users-status">Status</Label>
              <Select
                id="users-status"
                value={query.isActive}
                onChange={(event) =>
                  setQuery((current) => ({
                    ...current,
                    isActive: event.target.value as ListUsersQuery['isActive'],
                    page: 1,
                  }))
                }
              >
                <option value="all">All</option>
                <option value="true">Active</option>
                <option value="false">Inactive</option>
              </Select>
            </div>
          </div>

          {users.isPending ? (
            <div className="space-y-2" aria-busy="true" aria-label="Loading users">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : null}

          {users.isError ? (
            <ErrorAlert
              message={errorMessage(users.error, 'Unable to load users.')}
              onRetry={() => void users.refetch()}
            />
          ) : null}

          {users.data && items.length === 0 ? (
            <EmptyState
              title="No users found"
              description="Try a different search or status filter."
            />
          ) : null}

          {items.length > 0 ? (
            <Table aria-label="Users">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Name</TableHead>
                  <TableHead scope="col">Email</TableHead>
                  <TableHead scope="col">Roles</TableHead>
                  <TableHead scope="col">Status</TableHead>
                  <TableHead scope="col" className="text-right">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">
                      {item.firstName} {item.lastName}
                    </TableCell>
                    <TableCell>{item.email}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {item.roles.length ? (
                          item.roles.map((role) => (
                            <Badge key={role} variant="secondary">
                              {role}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={item.isActive ? 'success' : 'destructive'}>
                        {item.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        {canUpdate ? (
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Edit ${item.email}`}
                            onClick={() => setEditTarget(item)}
                          >
                            Edit
                          </Button>
                        ) : null}
                        {canUpdate ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setPendingAction({
                                kind: item.isActive ? 'deactivate' : 'reactivate',
                                user: item,
                              })
                            }
                          >
                            {item.isActive ? 'Deactivate' : 'Reactivate'}
                          </Button>
                        ) : null}
                        {canDelete ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setPendingAction({ kind: 'delete', user: item })}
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
              Page {query.page} of {totalPages} · {users.data?.total ?? 0} total
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={query.page <= 1 || users.isFetching}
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
                disabled={query.page >= totalPages || users.isFetching}
                onClick={() => setQuery((current) => ({ ...current, page: current.page + 1 }))}
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <CreateUserDialog open={createOpen} onClose={() => setCreateOpen(false)} />
      <EditUserDialog user={editTarget} onClose={() => setEditTarget(null)} />

      <ConfirmationDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.kind === 'delete'
            ? 'Delete this user?'
            : pendingAction?.kind === 'reactivate'
              ? 'Reactivate this user?'
              : 'Deactivate this user?'
        }
        description={
          pendingAction?.kind === 'delete'
            ? `${pendingAction.user.email} will be soft-deleted and can no longer sign in.`
            : `${pendingAction?.user.email ?? ''} will ${pendingAction?.kind === 'reactivate' ? 'regain' : 'lose'} access.`
        }
        confirmLabel={pendingAction?.kind === 'delete' ? 'Delete user' : 'Confirm'}
        pending={setActive.isPending || remove.isPending}
        onConfirm={() => void confirmAction()}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
