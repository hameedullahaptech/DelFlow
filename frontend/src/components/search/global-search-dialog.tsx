'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2, Search } from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useDebouncedValue, useGlobalSearch } from '@/hooks/use-search';
import { cn } from '@/lib/utils';
import type { SearchResponse } from '@/types/search.type';

function ResultGroup<T>({
  title,
  items,
  render,
}: {
  title: string;
  items: T[];
  render: (item: T) => React.ReactNode;
}) {
  if (items.length === 0) return null;
  return (
    <section aria-label={title} className="space-y-2">
      <h3 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </h3>
      <ul className="space-y-1">{items.map(render)}</ul>
    </section>
  );
}

function hrefFor(
  item:
    | SearchResponse['projects'][number]
    | SearchResponse['tasks'][number]
    | SearchResponse['comments'][number],
) {
  if (item.type === 'project') return `/projects/${item.id}`;
  if (item.type === 'task') return `/projects/${item.projectId}/tasks/${item.id}`;
  return `/projects/${item.projectId}/tasks/${item.taskId}`;
}

export function GlobalSearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounced = useDebouncedValue(q, 300);
  const query = useMemo(
    () => ({ q: debounced.trim(), type: 'task,project,comment' as const, page: 1, limit: 10 }),
    [debounced],
  );
  const search = useGlobalSearch(query, open && debounced.trim().length > 0);

  const flat = useMemo(() => {
    const data = search.data;
    if (!data) return [];
    return [...data.projects, ...data.tasks, ...data.comments];
  }, [search.data]);

  useEffect(() => {
    if (open) {
      setQ('');
      setActive(0);
      const t = setTimeout(() => inputRef.current?.focus(), 0);
      return () => clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [debounced]);
  const prevPathname = useRef(pathname);
  useEffect(() => {
    if (prevPathname.current !== pathname && open) {
      close();
    }
    prevPathname.current = pathname;
  }, [pathname, open]); // eslint-disable-line react-hooks/exhaustive-deps

  function close() {
    setQ('');
    onClose();
  }
  function go(index: number) {
    const item = flat[index];
    if (!item) return;
    close();
    router.push(hrefFor(item));
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Search"
      description="Search projects, tasks, and comments."
      className="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            ref={inputRef}
            aria-label="Global search"
            placeholder="Search projects, tasks, comments..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="pl-9"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                close();
              }
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, Math.max(flat.length - 1, 0)));
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              }
              if (e.key === 'Enter') {
                e.preventDefault();
                go(active);
              }
            }}
          />
        </div>
        {debounced.trim().length === 0 ? (
          <p className="text-sm text-muted-foreground">Type to search across your workspace.</p>
        ) : null}
        {search.isPending && debounced.trim().length > 0 ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Searching...
          </div>
        ) : null}
        {search.isError ? (
          <p role="alert" className="text-sm text-destructive">
            Unable to load search results. Please try again.
          </p>
        ) : null}
        {search.data && flat.length === 0 && !search.isPending ? (
          <p className="text-sm text-muted-foreground">No results found.</p>
        ) : null}
        {search.data && flat.length > 0 ? (
          <div className="max-h-[60vh] space-y-4 overflow-y-auto pr-1">
            {(() => {
              let idx = -1;
              const itemClass = (i: number) =>
                cn(
                  'block rounded-md px-3 py-2 text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  i === active && 'bg-accent',
                );
              return (
                <>
                  <ResultGroup
                    title="Projects"
                    items={search.data.projects}
                    render={(item) => {
                      idx += 1;
                      const i = idx;
                      return (
                        <li key={`p-${item.id}`}>
                          <Link href={hrefFor(item)} className={itemClass(i)} onClick={close}>
                            <div className="font-medium">{item.name}</div>
                            {item.description ? (
                              <div className="truncate text-xs text-muted-foreground">
                                {item.description}
                              </div>
                            ) : null}
                          </Link>
                        </li>
                      );
                    }}
                  />
                  <ResultGroup
                    title="Tasks"
                    items={search.data.tasks}
                    render={(item) => {
                      idx += 1;
                      const i = idx;
                      return (
                        <li key={`t-${item.id}`}>
                          <Link href={hrefFor(item)} className={itemClass(i)} onClick={close}>
                            <div className="font-medium">{item.title}</div>
                            <div className="truncate text-xs text-muted-foreground">
                              {item.projectName}
                              {item.description ? ` ? ${item.description}` : ''}
                            </div>
                          </Link>
                        </li>
                      );
                    }}
                  />
                  <ResultGroup
                    title="Comments"
                    items={search.data.comments}
                    render={(item) => {
                      idx += 1;
                      const i = idx;
                      return (
                        <li key={`c-${item.id}`}>
                          <Link href={hrefFor(item)} className={itemClass(i)} onClick={close}>
                            <div className="font-medium">Comment</div>
                            <div className="truncate text-xs text-muted-foreground">
                              {item.preview}
                            </div>
                          </Link>
                        </li>
                      );
                    }}
                  />
                </>
              );
            })()}
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
