'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Server components cannot write refreshed cookies. When a protected page is
 * rendered with an expired access token, this gate asks the BFF /auth/me route
 * to refresh through the HttpOnly refresh cookie, then re-renders the server
 * layout so it can read the newly written cookies.
 */
export function SessionRefreshGate({
  hasServerUser,
  children,
}: {
  hasServerUser: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const [isRefreshing, setIsRefreshing] = useState(!hasServerUser);

  useEffect(() => {
    if (hasServerUser) {
      setIsRefreshing(false);
      return;
    }

    let active = true;
    setIsRefreshing(true);

    const recover = async (): Promise<void> => {
      try {
        const response = await fetch('/api/auth/me', {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!active) return;
        if (response.ok) {
          router.refresh();
          return;
        }
        router.replace('/login');
      } catch {
        if (active) router.replace('/login');
      }
    };

    void recover();
    return () => {
      active = false;
    };
  }, [hasServerUser, router]);

  if (!isRefreshing) return <>{children}</>;

  return (
    <main id="main-content" role="status" aria-live="polite" className="p-8">
      <p>Restoring your session…</p>
    </main>
  );
}
