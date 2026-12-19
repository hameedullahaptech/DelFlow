import type { ReactNode } from 'react';
import { Brand } from '@/components/shared/brand';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-muted/40">
      <header className="mx-auto flex w-full max-w-6xl items-center px-6 py-6">
        <Brand href="/" />
      </header>
      <main id="main-content" className="flex flex-1 items-center justify-center px-6 pb-16">
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
