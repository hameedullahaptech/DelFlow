'use client';

import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { describedBy, FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorAlert } from '@/components/ui/error-alert';
import { useToast } from '@/hooks/use-toast';
import { useProfile, useUpdateProfile } from '@/hooks/use-profile';
import { errorMessage } from '@/lib/errors';
import { updateProfileSchema } from '@/schemas/user.schema';
import type { UpdateProfileInput } from '@/types/user.type';

export function ProfileView() {
  const profile = useProfile();
  const update = useUpdateProfile();
  const { notify } = useToast();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<UpdateProfileInput>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: { firstName: '', lastName: '', avatarUrl: '', timezone: 'UTC' },
  });

  useEffect(() => {
    if (!profile.data) return;
    reset({
      firstName: profile.data.firstName,
      lastName: profile.data.lastName,
      avatarUrl: profile.data.avatarUrl ?? '',
      timezone: profile.data.timezone,
    });
  }, [profile.data, reset]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await update.mutateAsync(values);
      notify({ title: 'Profile updated', variant: 'success' });
    } catch (error) {
      notify({
        title: 'Could not update profile',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  });

  return (
    <div id="main-content" className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Profile</h1>
        <p className="mt-1 text-sm text-muted-foreground">Update your personal details.</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Personal details</CardTitle>
            <CardDescription>Your name and timezone are visible to administrators.</CardDescription>
          </CardHeader>
          <CardContent>
            {profile.isPending ? (
              <div className="space-y-3" aria-busy="true" aria-label="Loading profile">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : null}
            {profile.isError ? (
              <ErrorAlert
                message={errorMessage(profile.error, 'Unable to load your profile.')}
                onRetry={() => void profile.refetch()}
              />
            ) : null}
            {profile.data ? (
              <form onSubmit={onSubmit} noValidate className="space-y-5">
                <FormField
                  id="profile-email"
                  label="Email"
                  description="Your sign-in address cannot be changed here."
                >
                  <Input
                    id="profile-email"
                    value={profile.data.email}
                    readOnly
                    aria-describedby="profile-email-description"
                  />
                </FormField>
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField
                    id="profile-first"
                    label="First name"
                    error={errors.firstName?.message}
                    required
                  >
                    <Input
                      id="profile-first"
                      aria-invalid={Boolean(errors.firstName)}
                      aria-describedby={describedBy('profile-first', Boolean(errors.firstName))}
                      {...register('firstName')}
                    />
                  </FormField>
                  <FormField
                    id="profile-last"
                    label="Last name"
                    error={errors.lastName?.message}
                    required
                  >
                    <Input
                      id="profile-last"
                      aria-invalid={Boolean(errors.lastName)}
                      aria-describedby={describedBy('profile-last', Boolean(errors.lastName))}
                      {...register('lastName')}
                    />
                  </FormField>
                </div>
                <FormField
                  id="profile-timezone"
                  label="Timezone"
                  error={errors.timezone?.message}
                  required
                >
                  <Input
                    id="profile-timezone"
                    aria-invalid={Boolean(errors.timezone)}
                    aria-describedby={describedBy('profile-timezone', Boolean(errors.timezone))}
                    {...register('timezone')}
                  />
                </FormField>
                <FormField id="profile-avatar" label="Avatar URL" error={errors.avatarUrl?.message}>
                  <Input
                    id="profile-avatar"
                    aria-invalid={Boolean(errors.avatarUrl)}
                    aria-describedby={describedBy('profile-avatar', Boolean(errors.avatarUrl))}
                    {...register('avatarUrl')}
                  />
                </FormField>
                <Button type="submit" disabled={update.isPending}>
                  {update.isPending ? 'Saving…' : 'Save changes'}
                </Button>
              </form>
            ) : null}
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Access</CardTitle>
            <CardDescription>Roles and permissions resolved by the API.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Roles
            </p>
            <div className="flex flex-wrap gap-2">
              {(profile.data?.roles ?? []).map((role) => (
                <Badge key={role}>{role}</Badge>
              ))}
              {profile.data && profile.data.roles.length === 0 ? (
                <span className="text-sm text-muted-foreground">No roles assigned</span>
              ) : null}
            </div>
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Permissions
            </p>
            <p className="text-sm text-muted-foreground">
              {profile.data?.permissions?.length ?? 0} effective permissions
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
