'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listPermissions } from '@/services/permissions.service';
import {
  assignRole,
  createRole,
  deleteRole,
  listRoles,
  removeRole,
  updateRole,
} from '@/services/roles.service';
import type { CreateRoleInput, UpdateRoleInput } from '@/types/role.type';
import { rolesQueryKeys, usersQueryKeys } from './query-keys';

export function useRoles() {
  return useQuery({ queryKey: rolesQueryKeys.list, queryFn: listRoles });
}

export function usePermissionsCatalog() {
  return useQuery({ queryKey: rolesQueryKeys.permissions, queryFn: listPermissions });
}

export function useCreateRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRoleInput) => createRole(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: rolesQueryKeys.all }),
  });
}

export function useUpdateRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateRoleInput }) => updateRole(id, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: rolesQueryKeys.all }),
  });
}

export function useDeleteRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteRole(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: rolesQueryKeys.all }),
  });
}

export function useAssignRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ roleId, userId }: { roleId: string; userId: string }) =>
      assignRole(roleId, userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: rolesQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: usersQueryKeys.all });
    },
  });
}

export function useRemoveRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ roleId, userId }: { roleId: string; userId: string }) =>
      removeRole(roleId, userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: rolesQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: usersQueryKeys.all });
    },
  });
}
