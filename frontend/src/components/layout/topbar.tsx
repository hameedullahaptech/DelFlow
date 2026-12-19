'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut, Menu, Search } from 'lucide-react';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { GlobalSearchDialog } from '@/components/search/global-search-dialog';
import { Button } from '@/components/ui/button';
import { useLogout } from '@/hooks/use-auth';
import { useToast } from '@/hooks/use-toast';
import { useUiStore } from '@/store/ui.store';
import type { AuthUser } from '@/types/auth.type';

export function Topbar({ user }: { user?: AuthUser | null }) {
  const { toggleSidebar } = useUiStore();
  const { notify } = useToast();
  const router = useRouter();
  const logout = useLogout();
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen(true);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  async function handleLogout() {
    try {
      await logout.mutateAsync();
      notify({
        title: 'Signed out',
        description: 'Your session has been cleared.',
        variant: 'success',
      });
      router.replace('/login');
      router.refresh();
    } catch {
      notify({ title: 'Sign out failed', description: 'Please try again.', variant: 'error' });
    }
  }

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-4 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:px-6">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        aria-label="Open navigation"
        onClick={toggleSidebar}
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </Button>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">Workspace</p>
        <p className="truncate text-xs text-muted-foreground">
          {user
            ? `${user.firstName} ${user.lastName} · ${user.email}`
            : 'Identity and access · Phase 1'}
        </p>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="hidden gap-2 text-muted-foreground sm:inline-flex"
        aria-label="Open global search"
        onClick={() => setSearchOpen(true)}
      >
        <Search className="h-4 w-4" aria-hidden="true" />
        Search
        <span className="rounded border px-1.5 py-0.5 text-[10px]">Ctrl K</span>
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="sm:hidden"
        aria-label="Open global search"
        onClick={() => setSearchOpen(true)}
      >
        <Search className="h-5 w-5" aria-hidden="true" />
      </Button>
      <NotificationBell />
      <GlobalSearchDialog open={searchOpen} onClose={() => setSearchOpen(false)} />
      {user ? (
        <Button
          variant="outline"
          size="sm"
          onClick={() => void handleLogout()}
          disabled={logout.isPending}
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Log out
        </Button>
      ) : null}
    </header>
  );
}
