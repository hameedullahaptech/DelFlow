import type { ReactNode } from 'react';
import { SessionRefreshGate } from '@/components/auth/session-refresh-gate';
import { AppShell } from '@/components/layout/app-shell';
import { getServerSessionUser } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export default async function ApplicationLayout({ children }: { children: ReactNode }) {
  const user = await getServerSessionUser();
  return (
    <SessionRefreshGate hasServerUser={Boolean(user)}>
      {user ? <AppShell user={user}>{children}</AppShell> : null}
    </SessionRefreshGate>
  );
}
