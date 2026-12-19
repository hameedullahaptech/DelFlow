import type { ReactNode } from 'react';
import type { AuthUser } from '@/types/auth.type';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';

export function AppShell({ children, user }: { children: ReactNode; user?: AuthUser | null }) {
  return (
    <div className="min-h-screen bg-background">
      <Sidebar />
      <div className="lg:pl-64">
        <Topbar user={user} />
        <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
