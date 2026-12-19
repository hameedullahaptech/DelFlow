'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getMySettings,
  getSystemSettings,
  updateMySettings,
  updateSystemSettings,
} from '@/services/settings.service';
import type { UpdateSettingsInput } from '@/types/settings.type';
import { settingsQueryKeys } from './query-keys';

export function useMySettings() {
  return useQuery({
    queryKey: settingsQueryKeys.me,
    queryFn: ({ signal }) => getMySettings(signal),
  });
}

export function useUpdateMySettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateSettingsInput) => updateMySettings(input),
    onSuccess: (data) => {
      client.setQueryData(settingsQueryKeys.me, data);
    },
  });
}

export function useSystemSettings(enabled = true) {
  return useQuery({
    queryKey: settingsQueryKeys.system,
    queryFn: ({ signal }) => getSystemSettings(signal),
    enabled,
  });
}

export function useUpdateSystemSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateSettingsInput) => updateSystemSettings(input),
    onSuccess: (data) => {
      client.setQueryData(settingsQueryKeys.system, data);
    },
  });
}
