export type ProjectStatus = 'active' | 'archived';
export type ProjectRole = 'owner' | 'manager' | 'contributor' | 'viewer';

export interface Project {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  ownerId: string;
  viewerRole?: ProjectRole;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectList {
  items: Project[];
  meta: { total: number; page: number; pageSize: number };
}

export interface ListProjectsQuery {
  page: number;
  pageSize: number;
  status: ProjectStatus | 'all';
  search: string;
  sort: 'createdAt' | 'updatedAt' | 'name';
  order: 'asc' | 'desc';
}

export interface CreateProjectInput {
  name: string;
  description?: string;
}

export interface UpdateProjectInput {
  name?: string;
  description?: string | null;
  status?: ProjectStatus;
}

export interface ProjectMember {
  id: string;
  projectId: string;
  userId: string;
  role: ProjectRole;
  joinedAt: string;
  email: string;
  firstName: string;
  lastName: string;
}

export interface AddProjectMemberInput {
  userId: string;
  role: ProjectRole;
}
