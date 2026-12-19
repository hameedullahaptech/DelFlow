'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { describedBy, FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/lib/errors';
import { resetPasswordSchema } from '@/schemas/auth.schema';
import { resetPassword } from '@/services/auth.service';
import type { ResetPasswordInput } from '@/types/auth.type';

export function ResetPasswordForm({ initialToken = '' }: { initialToken?: string }) {
  const router = useRouter();
  const [formError, setFormError] = useState('');
  const [message, setMessage] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token: initialToken, password: '', confirmPassword: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError('');
    setMessage('');
    try {
      setMessage(await resetPassword(values));
      router.push('/login');
    } catch (error) {
      setFormError(errorMessage(error, 'Unable to reset the password. Request a new link.'));
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Choose a new password</CardTitle>
        <CardDescription>
          Use at least 8 characters with upper, lower case and a number.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          {formError ? (
            <Alert variant="destructive" role="alert">
              {formError}
            </Alert>
          ) : null}
          {message ? (
            <Alert variant="success" role="status">
              {message}
            </Alert>
          ) : null}
          <FormField id="reset-token" label="Reset token" error={errors.token?.message} required>
            <Input
              id="reset-token"
              value={initialToken}
              readOnly
              aria-invalid={Boolean(errors.token)}
              aria-describedby={describedBy('reset-token', Boolean(errors.token))}
              {...register('token')}
            />
          </FormField>
          <FormField
            id="reset-password"
            label="New password"
            error={errors.password?.message}
            required
          >
            <Input
              id="reset-password"
              type="password"
              autoComplete="new-password"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={describedBy('reset-password', Boolean(errors.password))}
              {...register('password')}
            />
          </FormField>
          <FormField
            id="reset-confirm"
            label="Confirm password"
            error={errors.confirmPassword?.message}
          >
            <Input
              id="reset-confirm"
              type="password"
              autoComplete="new-password"
              aria-invalid={Boolean(errors.confirmPassword)}
              aria-describedby={describedBy('reset-confirm', Boolean(errors.confirmPassword))}
              {...register('confirmPassword')}
            />
          </FormField>
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Updating password…' : 'Reset password'}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            <Link href="/login" className="font-medium text-primary hover:underline">
              Back to sign in
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
