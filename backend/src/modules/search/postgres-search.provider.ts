import { Injectable } from '@nestjs/common';
import { Prisma, type TaskPriority, type TaskStatus } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';

export interface SearchPageInput {
  userId: string;
  normalizedQuery: string;
  projectId?: string;
  limit: number;
  offset: number;
}

export interface Scored<T> {
  items: T[];
  total: number;
}

export interface ProjectSearchItem {
  id: string;
  name: string;
  description: string | null;
}

export interface TaskSearchItem {
  id: string;
  title: string;
  description: string | null;
  projectId: string;
  projectName: string;
  status: TaskStatus;
  priority: TaskPriority;
}

export interface CommentSearchItem {
  id: string;
  taskId: string;
  projectId: string;
  preview: string;
}

interface ProjectRow {
  id: string;
  name: string;
  description: string | null;
}

interface TaskRow {
  id: string;
  title: string;
  description: string | null;
  projectId: string;
  projectName: string;
  status: string;
  priority: string;
}

interface CommentRow {
  id: string;
  taskId: string;
  projectId: string;
  preview: string;
}

interface CountRow {
  total: number | bigint | string;
}

/**
 * PostgreSQL full-text implementation behind SearchService. The expression
 * vectors match the GIN indexes in the Phase 4 migration exactly; replacing
 * this provider does not require controller or frontend changes.
 */
@Injectable()
export class PostgresSearchProvider {
  constructor(private readonly prisma: PrismaService) {}

  async searchProjects(input: SearchPageInput): Promise<Scored<ProjectSearchItem>> {
    const scope = input.projectId ? Prisma.sql`AND p.id = ${input.projectId}::uuid` : Prisma.sql``;
    const tsquery = Prisma.sql`websearch_to_tsquery('english', ${input.normalizedQuery})`;
    const [rows, counts] = await Promise.all([
      this.prisma.$queryRaw<ProjectRow[]>(Prisma.sql`
        WITH matched AS (
          SELECT
            p.id::text AS id,
            p.name,
            p.description,
            ts_rank(
              to_tsvector('english', coalesce(p.name, '')),
              ${tsquery}
            ) AS rank
          FROM projects p
          JOIN project_members pm
            ON pm.project_id = p.id AND pm.user_id = ${input.userId}::uuid
          JOIN users u
            ON u.id = pm.user_id AND u.is_active = TRUE AND u.deleted_at IS NULL
          WHERE p.deleted_at IS NULL
            ${scope}
            AND to_tsvector('english', coalesce(p.name, '')) @@ ${tsquery}
        )
        SELECT id, name, description
        FROM matched
        ORDER BY rank DESC, name ASC
        LIMIT ${input.limit} OFFSET ${input.offset}
      `),
      this.countProjects(input, scope, tsquery),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        description: row.description,
      })),
      total: counts,
    };
  }

  async searchTasks(input: SearchPageInput): Promise<Scored<TaskSearchItem>> {
    const scope = input.projectId
      ? Prisma.sql`AND t.project_id = ${input.projectId}::uuid`
      : Prisma.sql``;
    const tsquery = Prisma.sql`websearch_to_tsquery('english', ${input.normalizedQuery})`;
    const vector = Prisma.sql`to_tsvector('english', coalesce(t.title, '') || ' ' || coalesce(t.description, ''))`;
    const [rows, counts] = await Promise.all([
      this.prisma.$queryRaw<TaskRow[]>(Prisma.sql`
        WITH matched AS (
          SELECT
            t.id::text AS id,
            t.title,
            t.description,
            t.project_id::text AS "projectId",
            p.name AS "projectName",
            t.status,
            t.priority,
            ts_rank(${vector}, ${tsquery}) AS rank
          FROM tasks t
          JOIN projects p ON p.id = t.project_id
          JOIN project_members pm
            ON pm.project_id = t.project_id AND pm.user_id = ${input.userId}::uuid
          JOIN users u
            ON u.id = pm.user_id AND u.is_active = TRUE AND u.deleted_at IS NULL
          WHERE t.deleted_at IS NULL
            AND p.deleted_at IS NULL
            ${scope}
            AND ${vector} @@ ${tsquery}
        )
        SELECT
          id,
          title,
          description,
          "projectId",
          "projectName",
          status,
          priority
        FROM matched
        ORDER BY rank DESC, title ASC
        LIMIT ${input.limit} OFFSET ${input.offset}
      `),
      this.countTasks(input, scope, tsquery, vector),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        title: row.title,
        description: row.description,
        projectId: row.projectId,
        projectName: row.projectName,
        status: row.status as TaskStatus,
        priority: row.priority as TaskPriority,
      })),
      total: counts,
    };
  }

  async searchComments(input: SearchPageInput): Promise<Scored<CommentSearchItem>> {
    const scope = input.projectId
      ? Prisma.sql`AND t.project_id = ${input.projectId}::uuid`
      : Prisma.sql``;
    const tsquery = Prisma.sql`websearch_to_tsquery('english', ${input.normalizedQuery})`;
    const vector = Prisma.sql`to_tsvector('english', coalesce(c.content, ''))`;
    const [rows, counts] = await Promise.all([
      this.prisma.$queryRaw<CommentRow[]>(Prisma.sql`
        WITH matched AS (
          SELECT
            c.id::text AS id,
            c.task_id::text AS "taskId",
            t.project_id::text AS "projectId",
            left(regexp_replace(c.content, '[[:space:]]+', ' ', 'g'), 180) AS preview,
            ts_rank(${vector}, ${tsquery}) AS rank
          FROM task_comments c
          JOIN tasks t ON t.id = c.task_id
          JOIN projects p ON p.id = t.project_id
          JOIN project_members pm
            ON pm.project_id = t.project_id AND pm.user_id = ${input.userId}::uuid
          JOIN users u
            ON u.id = pm.user_id AND u.is_active = TRUE AND u.deleted_at IS NULL
          WHERE c.deleted_at IS NULL
            AND t.deleted_at IS NULL
            AND p.deleted_at IS NULL
            ${scope}
            AND ${vector} @@ ${tsquery}
        )
        SELECT id, "taskId", "projectId", preview
        FROM matched
        ORDER BY rank DESC, id ASC
        LIMIT ${input.limit} OFFSET ${input.offset}
      `),
      this.countComments(input, scope, tsquery, vector),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        taskId: row.taskId,
        projectId: row.projectId,
        preview: row.preview,
      })),
      total: counts,
    };
  }

  private async countProjects(
    input: SearchPageInput,
    scope: Prisma.Sql,
    tsquery: Prisma.Sql,
  ): Promise<number> {
    const rows = await this.prisma.$queryRaw<CountRow[]>(Prisma.sql`
      SELECT COUNT(*)::int AS total
      FROM projects p
      JOIN project_members pm
        ON pm.project_id = p.id AND pm.user_id = ${input.userId}::uuid
      JOIN users u
        ON u.id = pm.user_id AND u.is_active = TRUE AND u.deleted_at IS NULL
      WHERE p.deleted_at IS NULL
        ${scope}
        AND to_tsvector('english', coalesce(p.name, '')) @@ ${tsquery}
    `);
    return toCount(rows);
  }

  private async countTasks(
    input: SearchPageInput,
    scope: Prisma.Sql,
    tsquery: Prisma.Sql,
    vector: Prisma.Sql,
  ): Promise<number> {
    const rows = await this.prisma.$queryRaw<CountRow[]>(Prisma.sql`
      SELECT COUNT(*)::int AS total
      FROM tasks t
      JOIN projects p ON p.id = t.project_id
      JOIN project_members pm
        ON pm.project_id = t.project_id AND pm.user_id = ${input.userId}::uuid
      JOIN users u
        ON u.id = pm.user_id AND u.is_active = TRUE AND u.deleted_at IS NULL
      WHERE t.deleted_at IS NULL
        AND p.deleted_at IS NULL
        ${scope}
        AND ${vector} @@ ${tsquery}
    `);
    return toCount(rows);
  }

  private async countComments(
    input: SearchPageInput,
    scope: Prisma.Sql,
    tsquery: Prisma.Sql,
    vector: Prisma.Sql,
  ): Promise<number> {
    const rows = await this.prisma.$queryRaw<CountRow[]>(Prisma.sql`
      SELECT COUNT(*)::int AS total
      FROM task_comments c
      JOIN tasks t ON t.id = c.task_id
      JOIN projects p ON p.id = t.project_id
      JOIN project_members pm
        ON pm.project_id = t.project_id AND pm.user_id = ${input.userId}::uuid
      JOIN users u
        ON u.id = pm.user_id AND u.is_active = TRUE AND u.deleted_at IS NULL
      WHERE c.deleted_at IS NULL
        AND t.deleted_at IS NULL
        AND p.deleted_at IS NULL
        ${scope}
        AND ${vector} @@ ${tsquery}
    `);
    return toCount(rows);
  }
}

function toCount(rows: CountRow[]): number {
  const value = rows[0]?.total ?? 0;
  const parsed = typeof value === 'bigint' ? Number(value) : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
