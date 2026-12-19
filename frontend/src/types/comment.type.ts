export interface Comment {
  id: string;
  taskId: string;
  authorId: string;
  content: string;
  rawContent: string;
  mentionUserIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CommentList {
  items: Comment[];
  meta: { total: number; page: number; pageSize: number };
}

export interface CreateCommentInput {
  content: string;
}
