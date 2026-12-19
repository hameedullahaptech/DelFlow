'use client';

import { useQuery } from '@tanstack/react-query';
import { listProjectActivity, listTaskActivity } from '@/services/activity.service';
import { activityQueryKeys } from './query-keys';

export function useProjectActivity(projectId: string, page = 1, pageSize = 20) {
  return useQuery({
    queryKey: activityQueryKeys.project(projectId, page, pageSize),
    queryFn: ({ signal }) => listProjectActivity(projectId, page, pageSize, signal),
    placeholderData: (previous) => previous,
  });
}

export function useTaskActivity(taskId: string, page = 1, pageSize = 20) {
  return useQuery({
    queryKey: activityQueryKeys.task(taskId, page, pageSize),
    queryFn: ({ signal }) => listTaskActivity(taskId, page, pageSize, signal),
    placeholderData: (previous) => previous,
  });
}
