'use client';

import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorAlert } from '@/components/ui/error-alert';
import { FormField } from '@/components/ui/form';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/use-auth';
import {
  useMySettings,
  useSystemSettings,
  useUpdateMySettings,
  useUpdateSystemSettings,
} from '@/hooks/use-settings';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/errors';
import { updateSettingsSchema } from '@/schemas/settings.schema';
import type { UpdateSettingsInput } from '@/types/settings.type';

function applyTheme(theme: 'system' | 'light' | 'dark') {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
}

type SettingsFormValues = {
  notifications: { emailEnabled: boolean; inAppEnabled: boolean; dueSoonReminders: boolean };
  theme: 'system' | 'light' | 'dark';
  defaults: { taskView: 'list' | 'board'; pageSize: 20 | 50 | 100 };
};

function SettingsForm({
  title,
  description,
  initial,
  onSave,
  isSaving,
  canEdit = true,
}: {
  title: string;
  description: string;
  initial: SettingsFormValues;
  onSave: (values: UpdateSettingsInput) => Promise<void>;
  isSaving: boolean;
  canEdit?: boolean;
}) {
  const form = useForm<SettingsFormValues>({
    resolver: zodResolver(updateSettingsSchema) as never,
    defaultValues: initial,
  });

  useEffect(() => {
    form.reset(initial);
  }, [form, initial]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-6"
          aria-label={`${title} form`}
          onSubmit={form.handleSubmit(async (values) => {
            await onSave(values);
          })}
        >
          <fieldset className="space-y-4" disabled={!canEdit}>
            <legend className="text-sm font-semibold">Notifications</legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                {...form.register('notifications.emailEnabled')}
                disabled={!canEdit}
              />
              Email notifications enabled
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                {...form.register('notifications.inAppEnabled')}
                disabled={!canEdit}
              />
              In-app notifications enabled
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                {...form.register('notifications.dueSoonReminders')}
                disabled={!canEdit}
              />
              Due soon reminders
            </label>
          </fieldset>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id={`${title}-theme`} label="Theme">
              <Select id={`${title}-theme`} {...form.register('theme')} disabled={!canEdit}>
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </Select>
            </FormField>
            <FormField id={`${title}-taskView`} label="Default task view">
              <Select
                id={`${title}-taskView`}
                {...form.register('defaults.taskView')}
                disabled={!canEdit}
              >
                <option value="list">List</option>
                <option value="board">Board</option>
              </Select>
            </FormField>
            <FormField id={`${title}-pageSize`} label="Default page size">
              <Select
                id={`${title}-pageSize`}
                {...form.register('defaults.pageSize', { valueAsNumber: true })}
                disabled={!canEdit}
              >
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </Select>
            </FormField>
          </div>
          <Button type="submit" disabled={isSaving || !canEdit}>
            {isSaving ? 'Saving...' : 'Save settings'}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function SettingsView() {
  const { can } = useAuth();
  const { notify } = useToast();
  const canReadSystem = can('settings:read');
  const canUpdateSystem = can('settings:update');
  const mine = useMySettings();
  const system = useSystemSettings(canReadSystem);
  const updateMine = useUpdateMySettings();
  const updateSystem = useUpdateSystemSettings();

  useEffect(() => {
    if (mine.data?.settings.theme) applyTheme(mine.data.settings.theme);
  }, [mine.data?.settings.theme]);

  return (
    <div id="main-content" className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage your notification preferences, theme, and defaults.
        </p>
      </header>
      {mine.isPending ? (
        <div aria-busy="true" aria-label="Loading settings">
          <Skeleton className="h-64 w-full" />
        </div>
      ) : null}
      {mine.isError ? (
        <ErrorAlert
          message={errorMessage(mine.error, 'Unable to load settings.')}
          onRetry={() => void mine.refetch()}
        />
      ) : null}
      {mine.data ? (
        <Tabs defaultValue="user" idBase="settings">
          <TabsList>
            <TabsTrigger value="user">User</TabsTrigger>
            {canReadSystem ? <TabsTrigger value="system">System</TabsTrigger> : null}
          </TabsList>
          <TabsContent value="user">
            <SettingsForm
              title="User settings"
              description="These settings apply to your account."
              initial={mine.data.settings}
              isSaving={updateMine.isPending}
              onSave={async (values) => {
                try {
                  const saved = await updateMine.mutateAsync(values);
                  applyTheme(saved.settings.theme);
                  notify({ title: 'Settings saved', variant: 'success' });
                } catch (error) {
                  notify({
                    title: 'Save failed',
                    description: errorMessage(error, 'Please try again.'),
                    variant: 'error',
                  });
                }
              }}
            />
          </TabsContent>
          {canReadSystem ? (
            <TabsContent value="system">
              {system.isPending ? (
                <Skeleton className="h-64 w-full" aria-label="Loading system settings" />
              ) : null}
              {system.isError ? (
                <ErrorAlert
                  message={errorMessage(system.error, 'Unable to load system settings.')}
                  onRetry={() => void system.refetch()}
                />
              ) : null}
              {system.data ? (
                <SettingsForm
                  title="System settings"
                  description="These settings apply system-wide and require settings permissions."
                  initial={system.data.settings}
                  isSaving={updateSystem.isPending}
                  canEdit={canUpdateSystem}
                  onSave={async (values) => {
                    try {
                      await updateSystem.mutateAsync(values);
                      notify({ title: 'System settings saved', variant: 'success' });
                    } catch (error) {
                      notify({
                        title: 'Save failed',
                        description: errorMessage(error, 'Please try again.'),
                        variant: 'error',
                      });
                    }
                  }}
                />
              ) : null}
            </TabsContent>
          ) : null}
        </Tabs>
      ) : null}
    </div>
  );
}
