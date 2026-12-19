import { AlertTriangle, RotateCw } from 'lucide-react';
import { Alert } from './alert';
import { Button } from './button';

interface ErrorAlertProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorAlert({ message, onRetry, retryLabel = 'Retry' }: ErrorAlertProps) {
  return (
    <Alert variant="destructive" role="alert" className="flex flex-wrap items-center gap-3">
      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="flex-1">
        <p className="font-medium">Unable to load this content</p>
        <p className="mt-0.5 text-sm opacity-90">{message}</p>
      </div>
      {onRetry ? (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <RotateCw className="h-4 w-4" aria-hidden="true" />
          {retryLabel}
        </Button>
      ) : null}
    </Alert>
  );
}
