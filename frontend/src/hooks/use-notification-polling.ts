'use client';

import { useEffect, useRef } from 'react';

interface NotificationPollingOptions {
  enabled?: boolean;
  intervalMs?: number;
  baseRetryMs?: number;
  maxRetryMs?: number;
  poll: () => Promise<boolean>;
}

/**
 * Plain timeout-based polling (no WebSocket or SSE). Failed polls back off
 * exponentially; a successful poll restores the normal interval. All timers are
 * cleared on unmount or when polling is disabled.
 */
export function useNotificationPolling({
  enabled = true,
  intervalMs = 30_000,
  baseRetryMs = 5_000,
  maxRetryMs = 60_000,
  poll,
}: NotificationPollingOptions): void {
  const pollRef = useRef(poll);
  useEffect(() => {
    pollRef.current = poll;
  }, [poll]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;

    const schedule = (delay: number) => {
      timer = setTimeout(() => {
        void (async () => {
          try {
            const succeeded = await pollRef.current();
            if (cancelled) return;
            failures = 0;
            schedule(succeeded ? intervalMs : baseRetryMs);
          } catch {
            if (cancelled) return;
            failures += 1;
            schedule(Math.min(baseRetryMs * 2 ** (failures - 1), maxRetryMs));
          }
        })();
      }, delay);
    };

    schedule(intervalMs);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [enabled, intervalMs, baseRetryMs, maxRetryMs]);
}
