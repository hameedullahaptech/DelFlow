'use client';

import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useHealth } from '@/hooks/use-health';
import { cn } from '@/lib/utils';
import type { DependencyStatus } from '@/types/health.type';

function DependencyRow({ label, value }: { label: string; value: DependencyStatus }) {
  const healthy = value.status === 'up';
  return (
    <div className="flex items-center justify-between gap-4 border-t py-3 first:border-t-0">
      <div className="flex items-center gap-2">
        {healthy ? (
          <CheckCircle2
            className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
        ) : (
          <AlertCircle className="h-4 w-4 text-destructive" aria-hidden="true" />
        )}
        <span className="text-sm font-medium">{label}</span>
      </div>
      <div className="text-right">
        <p
          className={cn(
            'text-sm font-medium',
            healthy ? 'text-emerald-700 dark:text-emerald-300' : 'text-destructive',
          )}
        >
          {healthy ? 'Connected' : 'Unavailable'}
        </p>
        <p className="text-xs text-muted-foreground">{value.responseTimeMs} ms</p>
      </div>
    </div>
  );
}

export function HealthStatus() {
  const { data, isPending, isError, error, refetch, isFetching } = useHealth();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Platform health
          {isFetching && !isPending ? (
            <Loader2
              className="h-4 w-4 animate-spin text-muted-foreground"
              aria-label="Refreshing"
            />
          ) : null}
        </CardTitle>
        <CardDescription>Live API and dependency status from /api/v1/health</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isPending ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading platform health">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : null}

        {isError ? (
          <div className="space-y-3">
            <Alert variant="destructive">
              {error instanceof Error ? error.message : 'Health check failed.'}
            </Alert>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        ) : null}

        {data ? (
          <div>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm text-muted-foreground">API status</span>
              <span
                className={cn(
                  'rounded-full px-2.5 py-1 text-xs font-semibold',
                  data.status === 'ok'
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'bg-destructive/10 text-destructive',
                )}
              >
                {data.status === 'ok' ? 'Operational' : 'Degraded'}
              </span>
            </div>
            <DependencyRow label="PostgreSQL" value={data.checks.database} />
            <DependencyRow label="Redis" value={data.checks.redis} />
            <DependencyRow label="Queue" value={data.checks.queue} />
            <p className="mt-4 text-xs text-muted-foreground">
              Updated {new Date(data.timestamp ?? new Date().toISOString()).toLocaleString()}
            </p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
