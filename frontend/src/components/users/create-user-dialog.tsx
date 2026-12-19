'use client';

import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { describedBy, FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCreateUser } from '@/hooks/use-users';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/errors';
import { createUserSchema } from '@/schemas/user.schema';
import type { CreateUserInput } from '@/types/user.type';

const defaults: CreateUserInput = {
  email: '',
  password: '',
  firstName: '',
  lastName: '',
  timezone: 'UTC',
};

export function CreateUserDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateUser();
  const { notify } = useToast();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateUserInput>({
    resolver: zodResolver(createUserSchema),
    defaultValues: defaults,
  });

  useEffect(() => {
    if (!open) reset(defaults);
  }, [open, reset]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await create.mutateAsync(values);
      notify({ title: 'User created', description: values.email, variant: 'success' });
      onClose();
    } catch (error) {
      notify({
        title: 'Could not create user',
        description: errorMessage(error, 'Check the details and try again.'),
        variant: 'error',
      });
    }
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Create user"
      description="New accounts receive the member role by default."
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" form="create-user-form" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create user'}
          </Button>
        </>
      }
    >
      <form id="create-user-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {create.isError ? (
          <Alert variant="destructive" role="alert">
            {errorMessage(create.error, 'Could not create the user.')}
          </Alert>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="new-first-name"
            label="First name"
            error={errors.firstName?.message}
            required
          >
            <Input
              id="new-first-name"
              aria-invalid={Boolean(errors.firstName)}
              aria-describedby={describedBy('new-first-name', Boolean(errors.firstName))}
              {...register('firstName')}
            />
          </FormField>
          <FormField id="new-last-name" label="Last name" error={errors.lastName?.message} required>
            <Input
              id="new-last-name"
              aria-invalid={Boolean(errors.lastName)}
              aria-describedby={describedBy('new-last-name', Boolean(errors.lastName))}
              {...register('lastName')}
            />
          </FormField>
        </div>
        <FormField id="new-email" label="Email" error={errors.email?.message} required>
          <Input
            id="new-email"
            type="email"
            autoComplete="off"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={describedBy('new-email', Boolean(errors.email))}
            {...register('email')}
          />
        </FormField>
        <FormField
          id="new-password"
          label="Temporary password"
          description="At least 8 characters with upper case, lower case and a number."
          error={errors.password?.message}
          required
        >
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={describedBy('new-password', Boolean(errors.password), true)}
            {...register('password')}
          />
        </FormField>
        <div className="space-y-2">
          <Label htmlFor="new-timezone">Timezone</Label>
          <Input id="new-timezone" {...register('timezone')} />
        </div>
      </form>
    </Dialog>
  );
}
