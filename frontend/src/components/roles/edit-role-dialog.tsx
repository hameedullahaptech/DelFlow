'use client';

import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { ErrorAlert } from '@/components/ui/error-alert';
import { describedBy, FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { usePermissionsCatalog, useUpdateRole } from '@/hooks/use-roles';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/errors';
import { updateRoleSchema } from '@/schemas/role.schema';
import type { Role, UpdateRoleInput } from '@/types/role.type';

const PHASE_1_PREFIXES = ['users:', 'roles:'];

function defaultsFor(role: Role | null): UpdateRoleInput {
  return {
    description: role?.description ?? '',
    permissionKeys: role?.permissions ?? [],
  };
}

export function EditRoleDialog({ role, onClose }: { role: Role | null; onClose: () => void }) {
  const catalog = usePermissionsCatalog();
  const update = useUpdateRole();
  const { notify } = useToast();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<UpdateRoleInput>({
    resolver: zodResolver(updateRoleSchema),
    defaultValues: defaultsFor(null),
  });

  useEffect(() => {
    if (role) reset(defaultsFor(role));
  }, [role, reset]);

  const onSubmit = handleSubmit(async (values) => {
    if (!role) return;
    try {
      await update.mutateAsync({ id: role.id, input: values });
      notify({ title: 'Role updated', description: role.name, variant: 'success' });
      onClose();
    } catch (error) {
      notify({
        title: 'Could not update role',
        description: errorMessage(error, 'Check the role details and try again.'),
        variant: 'error',
      });
    }
  });

  const permissions = (catalog.data ?? []).filter((permission) =>
    PHASE_1_PREFIXES.some((prefix) => permission.key.startsWith(prefix)),
  );

  return (
    <Dialog
      open={Boolean(role)}
      onClose={onClose}
      title="Edit role"
      description={role ? `Update description and permissions for ${role.name}.` : ''}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={update.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="edit-role-form" disabled={update.isPending}>
            {update.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form id="edit-role-form" onSubmit={onSubmit} noValidate className="space-y-5">
        {update.isError ? (
          <ErrorAlert
            message={errorMessage(update.error, 'The API rejected this update.')}
            onRetry={() => void update.reset()}
          />
        ) : null}
        <FormField
          id="edit-role-description"
          label="Description"
          error={errors.description?.message}
        >
          <Input
            id="edit-role-description"
            aria-invalid={Boolean(errors.description)}
            aria-describedby={describedBy('edit-role-description', Boolean(errors.description))}
            {...register('description')}
          />
        </FormField>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Permissions</legend>
          {errors.permissionKeys ? (
            <p role="alert" className="text-sm text-destructive">
              {errors.permissionKeys.message}
            </p>
          ) : null}
          {catalog.isPending ? (
            <div className="space-y-2" aria-busy="true" aria-label="Loading permissions">
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-6 w-full" />
            </div>
          ) : null}
          {catalog.isError ? (
            <ErrorAlert
              message={errorMessage(catalog.error, 'Unable to load permissions.')}
              onRetry={() => void catalog.refetch()}
            />
          ) : null}
          {permissions.map((permission) => (
            <label
              key={permission.key}
              htmlFor={`edit-permission-${permission.key}`}
              className="flex items-start gap-3 rounded-md border p-3 text-sm"
            >
              <Checkbox
                id={`edit-permission-${permission.key}`}
                value={permission.key}
                aria-describedby={`edit-permission-${permission.key}-description`}
                {...register('permissionKeys')}
              />
              <span>
                <span className="font-medium">{permission.key}</span>
                <span
                  id={`edit-permission-${permission.key}-description`}
                  className="block text-xs text-muted-foreground"
                >
                  {permission.description}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      </form>
    </Dialog>
  );
}
