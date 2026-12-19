'use client';

import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ErrorAlert } from '@/components/ui/error-alert';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { useAssignRole, useRemoveRole } from '@/hooks/use-roles';
import { useUsers } from '@/hooks/use-users';
import { DEFAULT_USERS_QUERY } from '@/lib/constants';
import { errorMessage } from '@/lib/errors';
import type { Role } from '@/types/role.type';

export function AssignRoleDialog({
  role,
  open,
  onClose,
}: {
  role: Role | null;
  open: boolean;
  onClose: () => void;
}) {
  const [userId, setUserId] = useState('');
  const users = useUsers({ ...DEFAULT_USERS_QUERY, pageSize: 100 });
  const assign = useAssignRole();
  const remove = useRemoveRole();
  const { notify } = useToast();
  const pending = assign.isPending || remove.isPending;

  async function run(action: 'assign' | 'remove') {
    if (!role || !userId) return;
    try {
      if (action === 'assign') {
        await assign.mutateAsync({ roleId: role.id, userId });
      } else {
        await remove.mutateAsync({ roleId: role.id, userId });
      }
      notify({
        title: action === 'assign' ? 'Role assigned' : 'Role removed',
        description: `${role.name} · ${users.data?.items.find((item) => item.id === userId)?.email ?? userId}`,
        variant: 'success',
      });
      setUserId('');
      onClose();
    } catch (error) {
      notify({
        title: 'Role change failed',
        description: errorMessage(error, 'The API rejected this role change.'),
        variant: 'error',
      });
    }
  }

  return (
    <Dialog
      open={open && Boolean(role)}
      onClose={onClose}
      title={`Assign ${role?.name ?? 'role'}`}
      description="Changes take effect immediately and are checked again by the API."
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => void run('remove')}
            disabled={pending || !userId}
          >
            Remove role
          </Button>
          <Button type="button" onClick={() => void run('assign')} disabled={pending || !userId}>
            Assign role
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Alert role="status">Role assignments are visible in the users list after refresh.</Alert>
        <div className="space-y-2">
          <Label htmlFor="assign-user">Select user</Label>
          {users.isPending ? <Skeleton className="h-10 w-full" aria-label="Loading users" /> : null}
          {users.isError ? (
            <ErrorAlert
              message={errorMessage(users.error, 'Unable to load users.')}
              onRetry={() => void users.refetch()}
            />
          ) : null}
          <Select
            id="assign-user"
            value={userId}
            onChange={(event) => setUserId(event.target.value)}
          >
            <option value="">Choose a user…</option>
            {(users.data?.items ?? []).map((user) => (
              <option key={user.id} value={user.id}>
                {user.firstName} {user.lastName} ({user.email})
              </option>
            ))}
          </Select>
        </div>
      </div>
    </Dialog>
  );
}
