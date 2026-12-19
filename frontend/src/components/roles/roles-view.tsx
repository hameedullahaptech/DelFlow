'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorAlert } from '@/components/ui/error-alert';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';
import { useDeleteRole, useRoles } from '@/hooks/use-roles';
import { errorMessage } from '@/lib/errors';
import type { Role } from '@/types/role.type';
import { AssignRoleDialog } from './assign-role-dialog';
import { CreateRoleDialog } from './create-role-dialog';
import { EditRoleDialog } from './edit-role-dialog';

export function RolesView() {
  const { can } = useAuth();
  const { notify } = useToast();
  const roles = useRoles();
  const remove = useDeleteRole();
  const [createOpen, setCreateOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<Role | null>(null);
  const [editTarget, setEditTarget] = useState<Role | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Role | null>(null);

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await remove.mutateAsync(deleteTarget.id);
      notify({ title: 'Role deleted', description: deleteTarget.name, variant: 'success' });
      setDeleteTarget(null);
    } catch (error) {
      notify({
        title: 'Could not delete role',
        description: errorMessage(error, 'The API rejected this action.'),
        variant: 'error',
      });
    }
  }

  const items = roles.data?.items ?? [];

  return (
    <div id="main-content" className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Roles</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review permissions and assign roles. System roles are protected by the API.
          </p>
        </div>
        {can('roles:create') ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create role
          </Button>
        ) : null}
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Role catalog</CardTitle>
          <CardDescription>
            {roles.data?.total ?? 0} roles · permissions shown are granted by each role
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {roles.isPending ? (
            <div className="space-y-2" aria-busy="true" aria-label="Loading roles">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : null}
          {roles.isError ? (
            <ErrorAlert
              message={errorMessage(roles.error, 'Unable to load roles.')}
              onRetry={() => void roles.refetch()}
            />
          ) : null}
          {roles.data && items.length === 0 ? (
            <EmptyState title="No roles found" description="Create a custom role to get started." />
          ) : null}
          {items.length > 0 ? (
            <Table aria-label="Roles">
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Role</TableHead>
                  <TableHead scope="col">Permissions</TableHead>
                  <TableHead scope="col">Users</TableHead>
                  <TableHead scope="col" className="text-right">
                    Actions
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((role) => (
                  <TableRow key={role.id}>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{role.name}</span>
                        {role.isSystem ? <Badge variant="outline">System</Badge> : null}
                      </div>
                      {role.description ? (
                        <p className="mt-1 text-xs text-muted-foreground">{role.description}</p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex max-w-md flex-wrap gap-1">
                        {role.permissions.map((permission) => (
                          <Badge key={permission} variant="secondary">
                            {permission}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell>{role.userCount}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        {can('roles:assign') ? (
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Assign ${role.name} to user`}
                            onClick={() => setAssignTarget(role)}
                          >
                            Assign
                          </Button>
                        ) : null}
                        {can('roles:update') && !role.isSystem ? (
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Edit ${role.name}`}
                            onClick={() => setEditTarget(role)}
                          >
                            Edit
                          </Button>
                        ) : null}
                        {can('roles:delete') && !role.isSystem ? (
                          <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(role)}>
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
        </CardContent>
      </Card>

      <CreateRoleDialog open={createOpen} onClose={() => setCreateOpen(false)} />
      {assignTarget ? (
        <AssignRoleDialog role={assignTarget} open onClose={() => setAssignTarget(null)} />
      ) : null}
      <EditRoleDialog role={editTarget} onClose={() => setEditTarget(null)} />
      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete this role?"
        description={`${deleteTarget?.name ?? ''} will be removed from every user who holds it.`}
        confirmLabel="Delete role"
        pending={remove.isPending}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
