'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authQueryKeys } from './use-auth';
import { profileQueryKeys } from './query-keys';
import { getProfile, updateProfile } from '@/services/users.service';
import type { UpdateProfileInput } from '@/types/user.type';

export function useProfile() {
  return useQuery({
    queryKey: profileQueryKeys.me,
    queryFn: getProfile,
  });
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProfileInput) => updateProfile(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: profileQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: authQueryKeys.me });
    },
  });
}
