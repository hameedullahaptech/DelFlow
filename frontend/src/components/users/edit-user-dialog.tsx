'use client';

import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { describedBy, FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { useUpdateUser } from '@/hooks/use-users';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/errors';
import { updateUserSchema } from '@/schemas/user.schema';
import type { UpdateUserInput, User } from '@/types/user.type';

function defaultsFor(user: User | null): UpdateUserInput {
  return {
    firstName: user?.firstName ?? '',
    lastName: user?.lastName ?? '',
    timezone: user?.timezone ?? 'UTC',
  };
}

export function EditUserDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const update = useUpdateUser();
  const { notify } = useToast();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<UpdateUserInput>({
    resolver: zodResolver(updateUserSchema),
    defaultValues: defaultsFor(null),
  });

  useEffect(() => {
    if (user) reset(defaultsFor(user));
  }, [user, reset]);

  const onSubmit = handleSubmit(async (values) => {
    if (!user) return;
    try {
      await update.mutateAsync({ id: user.id, input: values });
      notify({ title: 'User updated', description: user.email, variant: 'success' });
      onClose();
    } catch (error) {
      notify({
        title: 'Could not update user',
        description: errorMessage(error, 'Check the details and try again.'),
        variant: 'error',
      });
    }
  });

  return (
    <Dialog
      open={Boolean(user)}
      onClose={onClose}
      title="Edit user"
      description={user ? `${user.email} (email address cannot be changed)` : ''}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={update.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="edit-user-form" disabled={update.isPending}>
            {update.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form id="edit-user-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {update.isError ? (
          <Alert variant="destructive" role="alert">
            {errorMessage(update.error, 'Could not update the user.')}
          </Alert>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="edit-first-name"
            label="First name"
            error={errors.firstName?.message}
            required
          >
            <Input
              id="edit-first-name"
              aria-invalid={Boolean(errors.firstName)}
              aria-describedby={describedBy('edit-first-name', Boolean(errors.firstName))}
              {...register('firstName')}
            />
          </FormField>
          <FormField
            id="edit-last-name"
            label="Last name"
            error={errors.lastName?.message}
            required
          >
            <Input
              id="edit-last-name"
              aria-invalid={Boolean(errors.lastName)}
              aria-describedby={describedBy('edit-last-name', Boolean(errors.lastName))}
              {...register('lastName')}
            />
          </FormField>
        </div>
        <FormField id="edit-timezone" label="Timezone" error={errors.timezone?.message}>
          <Input
            id="edit-timezone"
            aria-invalid={Boolean(errors.timezone)}
            aria-describedby={describedBy('edit-timezone', Boolean(errors.timezone))}
            {...register('timezone')}
          />
        </FormField>
      </form>
    </Dialog>
  );
}
