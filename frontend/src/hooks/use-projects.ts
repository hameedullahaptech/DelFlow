'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addProjectMember,
  changeProjectMemberRole,
  createProject,
  createTask,
  deleteProject,
  getProject,
  listProjectMembers,
  listProjects,
  listTasks,
  removeProjectMember,
  updateProject,
} from '@/services/projects.service';
import {
  deleteTask,
  getTask,
  updateTask,
  updateTaskPriority,
  updateTaskStatus,
} from '@/services/tasks.service';
import type {
  AddProjectMemberInput,
  CreateProjectInput,
  ListProjectsQuery,
  ProjectMember,
  UpdateProjectInput,
} from '@/types/project.type';
import type {
  CreateTaskInput,
  ListTasksQuery,
  TaskStatus,
  UpdateTaskInput,
} from '@/types/task.type';
import { projectsQueryKeys, tasksQueryKeys } from './query-keys';

export function useProjects(query: ListProjectsQuery) {
  return useQuery({
    queryKey: projectsQueryKeys.list(query),
    queryFn: ({ signal }) => listProjects(query, signal),
    placeholderData: (previous) => previous,
  });
}

export function useProject(id: string) {
  return useQuery({ queryKey: projectsQueryKeys.detail(id), queryFn: () => getProject(id) });
}

export function useTask(id: string) {
  return useQuery({ queryKey: tasksQueryKeys.detail(id), queryFn: () => getTask(id) });
}

export function useProjectMembers(id: string) {
  return useQuery({
    queryKey: projectsQueryKeys.members(id),
    queryFn: () => listProjectMembers(id),
  });
}

export function useProjectTasks(projectId: string, query: ListTasksQuery) {
  return useQuery({
    queryKey: projectsQueryKeys.tasks(projectId, query),
    queryFn: ({ signal }) => listTasks(projectId, query, signal),
    placeholderData: (previous) => previous,
  });
}

export function useCreateProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateProjectInput) => createProject(input),
    onSuccess: () => client.invalidateQueries({ queryKey: projectsQueryKeys.all }),
  });
}

export function useUpdateProject(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateProjectInput) => updateProject(id, input),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: projectsQueryKeys.detail(id) });
      void client.invalidateQueries({ queryKey: projectsQueryKeys.all });
    },
  });
}

export function useDeleteProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteProject(id),
    onSuccess: () => client.invalidateQueries({ queryKey: projectsQueryKeys.all }),
  });
}

export function useAddProjectMember(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AddProjectMemberInput) => addProjectMember(projectId, input),
    onSuccess: () => client.invalidateQueries({ queryKey: projectsQueryKeys.members(projectId) }),
  });
}

export function useRemoveProjectMember(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => removeProjectMember(projectId, userId),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: projectsQueryKeys.members(projectId) });
      void client.invalidateQueries({ queryKey: ['projects', 'tasks', projectId] });
    },
  });
}

export function useChangeProjectMemberRole(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { userId: string; role: ProjectMember['role'] }) =>
      changeProjectMemberRole(projectId, input.userId, input.role),
    onSuccess: () => client.invalidateQueries({ queryKey: projectsQueryKeys.members(projectId) }),
  });
}

export function useCreateTask(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateTaskInput) => createTask(projectId, input),
    onSuccess: () => client.invalidateQueries({ queryKey: projectsQueryKeys.all }),
  });
}

export function useUpdateTask(taskId: string, projectId?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateTaskInput) => updateTask(taskId, input),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: tasksQueryKeys.detail(taskId) });
      if (projectId) void client.invalidateQueries({ queryKey: projectsQueryKeys.all });
    },
  });
}

export function useUpdateTaskStatus(taskId: string, projectId?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (status: Parameters<typeof updateTaskStatus>[1]) =>
      updateTaskStatus(taskId, status),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: tasksQueryKeys.detail(taskId) });
      if (projectId) void client.invalidateQueries({ queryKey: projectsQueryKeys.all });
    },
  });
}

export function useUpdateTaskPriority(taskId: string, projectId?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (priority: Parameters<typeof updateTaskPriority>[1]) =>
      updateTaskPriority(taskId, priority),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: tasksQueryKeys.detail(taskId) });
      if (projectId) void client.invalidateQueries({ queryKey: projectsQueryKeys.all });
    },
  });
}

export function useMoveTaskStatus(projectId?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, status }: { taskId: string; status: TaskStatus }) =>
      updateTaskStatus(taskId, status),
    onSuccess: (_task, variables) => {
      void client.invalidateQueries({ queryKey: tasksQueryKeys.detail(variables.taskId) });
      if (projectId) void client.invalidateQueries({ queryKey: projectsQueryKeys.all });
    },
  });
}

export function useDeleteTask(projectId?: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (taskId: string) => deleteTask(taskId),
    onSuccess: () => {
      if (projectId) void client.invalidateQueries({ queryKey: projectsQueryKeys.all });
    },
  });
}
