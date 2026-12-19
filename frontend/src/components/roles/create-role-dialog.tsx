'use client';

import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { ErrorAlert } from '@/components/ui/error-alert';
import { FormField, describedBy } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { useCreateRole, usePermissionsCatalog } from '@/hooks/use-roles';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/errors';
import { createRoleSchema, ROLE_NAME_MESSAGE } from '@/schemas/role.schema';
import type { CreateRoleInput } from '@/types/role.type';

const PHASE_1_PREFIXES = ['users:', 'roles:'];

export function CreateRoleDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const catalog = usePermissionsCatalog();
  const create = useCreateRole();
  const { notify } = useToast();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateRoleInput>({
    resolver: zodResolver(createRoleSchema),
    defaultValues: { name: '', description: '', permissionKeys: [] },
  });

  useEffect(() => {
    if (!open) reset({ name: '', description: '', permissionKeys: [] });
  }, [open, reset]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await create.mutateAsync(values);
      notify({ title: 'Role created', description: values.name, variant: 'success' });
      onClose();
    } catch (error) {
      notify({
        title: 'Could not create role',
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
      open={open}
      onClose={onClose}
      title="Create custom role"
      description="Choose the permissions this role should grant."
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="create-role-form" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create role'}
          </Button>
        </>
      }
    >
      <form id="create-role-form" onSubmit={onSubmit} noValidate className="space-y-5">
        <FormField
          id="role-name"
          label="Name"
          description={ROLE_NAME_MESSAGE}
          error={errors.name?.message}
          required
        >
          <Input
            id="role-name"
            placeholder="project_viewer"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={describedBy('role-name', Boolean(errors.name), true)}
            {...register('name')}
          />
        </FormField>
        <FormField id="role-description" label="Description" error={errors.description?.message}>
          <Input
            id="role-description"
            placeholder="What is this role for?"
            aria-invalid={Boolean(errors.description)}
            aria-describedby={describedBy('role-description', Boolean(errors.description))}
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
              htmlFor={`permission-${permission.key}`}
              className="flex items-start gap-3 rounded-md border p-3 text-sm"
            >
              <Checkbox
                id={`permission-${permission.key}`}
                value={permission.key}
                aria-describedby={`permission-${permission.key}-description`}
                {...register('permissionKeys')}
              />
              <span>
                <span className="font-medium">{permission.key}</span>
                <span
                  id={`permission-${permission.key}-description`}
                  className="block text-xs text-muted-foreground"
                >
                  {permission.description}
                </span>
              </span>
            </label>
          ))}
          {catalog.data && permissions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No Phase 1 permissions available.</p>
          ) : null}
        </fieldset>
        <p className="text-xs text-muted-foreground">
          The API remains authoritative: hiding an action here never grants access.
        </p>
      </form>
    </Dialog>
  );
}
