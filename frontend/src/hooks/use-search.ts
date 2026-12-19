'use client';

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { search, searchProject, searchProjectTasks } from '@/services/search.service';
import type { SearchQuery } from '@/types/search.type';
import { searchQueryKeys } from './query-keys';

export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function useGlobalSearch(query: SearchQuery, enabled = true) {
  return useQuery({
    queryKey: searchQueryKeys.global(query),
    queryFn: ({ signal }) => search(query, signal),
    enabled: enabled && query.q.trim().length > 0,
    placeholderData: (previous) => previous,
  });
}

export function useProjectSearch(projectId: string, query: SearchQuery, enabled = true) {
  return useQuery({
    queryKey: searchQueryKeys.project(projectId, query),
    queryFn: ({ signal }) => searchProject(projectId, query, signal),
    enabled: enabled && Boolean(projectId) && query.q.trim().length > 0,
    placeholderData: (previous) => previous,
  });
}

export function useProjectTaskSearch(projectId: string, query: SearchQuery, enabled = true) {
  return useQuery({
    queryKey: searchQueryKeys.projectTasks(projectId, query),
    queryFn: ({ signal }) => searchProjectTasks(projectId, query, signal),
    enabled: enabled && Boolean(projectId) && query.q.trim().length > 0,
    placeholderData: (previous) => previous,
  });
}
