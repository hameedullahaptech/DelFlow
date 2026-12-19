import { useQuery } from '@tanstack/react-query';
import { getHealth } from '@/services/health.service';

export const healthQueryKey = ['foundation', 'health'] as const;

export function useHealth() {
  return useQuery({
    queryKey: healthQueryKey,
    queryFn: ({ signal }) => getHealth(signal),
    staleTime: 15_000,
    retry: 1,
  });
}
