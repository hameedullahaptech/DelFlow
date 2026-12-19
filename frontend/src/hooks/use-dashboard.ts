'use client';

import { useQuery } from '@tanstack/react-query';
import { getDashboardSummary } from '@/services/dashboard.service';
import { dashboardQueryKeys } from './query-keys';

export function useDashboardSummary() {
  return useQuery({
    queryKey: dashboardQueryKeys.summary,
    queryFn: ({ signal }) => getDashboardSummary(signal),
  });
}
