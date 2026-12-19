export type SearchType = 'task' | 'project' | 'comment';
export type SearchTypeFilter = SearchType | 'task,project,comment';

export interface SearchProjectResult {
  id: string;
  name: string;
  description: string | null;
  type: 'project';
}

export interface SearchTaskResult {
  id: string;
  title: string;
  description: string | null;
  projectId: string;
  projectName: string;
  status: string;
  type: 'task';
}

export interface SearchCommentResult {
  id: string;
  taskId: string;
  projectId: string;
  preview: string;
  type: 'comment';
}

export interface SearchResponse {
  query: string;
  normalizedQuery: string;
  meta: { total: number; page: number; pageSize: number };
  projects: SearchProjectResult[];
  tasks: SearchTaskResult[];
  comments: SearchCommentResult[];
}

export interface SearchQuery {
  q: string;
  type?: SearchTypeFilter;
  projectId?: string;
  page?: number;
  limit?: number;
}
