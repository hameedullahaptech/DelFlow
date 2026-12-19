import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { JsonLoggerService } from '../../common/utils/json-logger.service';
import { ProjectAccessService } from '../projects/project-access.service';
import { CacheService } from '../cache/cache.service';
import type { SearchQueryDto, SearchResponseDto, SearchType } from './dto/search.dto';
import { SEARCH_TYPES } from './dto/search.dto';
import {
  PostgresSearchProvider,
  type CommentSearchItem,
  type ProjectSearchItem,
  type SearchPageInput,
  type TaskSearchItem,
} from './postgres-search.provider';

const CACHE_TTL_SECONDS = 30;
export const SEARCH_CACHE_PREFIX = 'search:';

export interface SearchScope {
  projectId?: string;
  tasksOnly?: boolean;
}

interface CacheIdentity {
  key: string;
}

/**
 * The single search abstraction required by SRS §18. All callers use search();
 * only this module knows that PostgreSQL FTS and Redis caching are underneath.
 */
@Injectable()
export class SearchService {
  constructor(
    private readonly provider: PostgresSearchProvider,
    private readonly cache: CacheService,
    private readonly access: ProjectAccessService,
    private readonly logger: JsonLoggerService,
  ) {}

  async search(
    userId: string,
    query: SearchQueryDto,
    scope: SearchScope = {},
  ): Promise<SearchResponseDto> {
    if (typeof query.q !== 'string' || query.q.trim().length === 0) {
      throw new BadRequestException('q must not be empty');
    }
    if (scope.projectId) await this.access.assertMember(scope.projectId, userId);

    const normalizedQuery = query.q.trim().replace(/\s+/g, ' ').toLowerCase();
    const types = this.resolveTypes(query.type, scope);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const identity = this.cacheIdentity(userId, {
      normalizedQuery,
      types,
      page,
      limit,
      scope: scope.projectId ?? 'global',
      tasksOnly: Boolean(scope.tasksOnly),
    });

    const cached = await this.readCache<SearchResponseDto>(identity.key);
    if (cached && this.isUsableResponse(cached, normalizedQuery)) return cached;

    const input: SearchPageInput = {
      userId,
      normalizedQuery,
      ...(scope.projectId ? { projectId: scope.projectId } : {}),
      limit,
      offset: (page - 1) * limit,
    };

    const [projects, tasks, comments] = await Promise.all([
      types.includes('project') ? this.provider.searchProjects(input) : Promise.resolve(null),
      types.includes('task') ? this.provider.searchTasks(input) : Promise.resolve(null),
      // §2.14 includes comments; §18 omits them. Functional scope wins and the
      // source inconsistency is documented in the Phase 4 acceptance report.
      types.includes('comment') ? this.provider.searchComments(input) : Promise.resolve(null),
    ]);

    const response: SearchResponseDto = {
      query: query.q,
      normalizedQuery,
      meta: {
        total: (projects?.total ?? 0) + (tasks?.total ?? 0) + (comments?.total ?? 0),
        page,
        pageSize: limit,
      },
      projects: (projects?.items ?? []).map((item) => this.projectResult(item)),
      tasks: (tasks?.items ?? []).map((item) => this.taskResult(item)),
      comments: (comments?.items ?? []).map((item) => this.commentResult(item)),
    };

    await this.writeCache(identity.key, response);
    return response;
  }

  async invalidateCache(): Promise<number> {
    try {
      return await this.cache.deleteByPrefix(SEARCH_CACHE_PREFIX);
    } catch (error: unknown) {
      this.logger.warn(
        `Search cache invalidation failed: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
        SearchService.name,
      );
      return 0;
    }
  }

  private resolveTypes(types: SearchType[] | undefined, scope: SearchScope): SearchType[] {
    if (scope.tasksOnly) return ['task'];
    const selected = types ?? [...SEARCH_TYPES];
    const unique = [...new Set(selected)].filter((type): type is SearchType =>
      (SEARCH_TYPES as readonly string[]).includes(type),
    );
    return unique.length > 0 ? unique : [...SEARCH_TYPES];
  }

  private cacheIdentity(
    userId: string,
    identity: {
      normalizedQuery: string;
      types: SearchType[];
      page: number;
      limit: number;
      scope: string;
      tasksOnly: boolean;
    },
  ): CacheIdentity {
    // §14's key omits the user; §18 requires user scoping. The user hash is a
    // stable prefix so invalidation can target only that user's entries.
    const userPrefix = `${SEARCH_CACHE_PREFIX}${createHash('sha256')
      .update(userId)
      .digest('hex')
      .slice(0, 16)}:`;
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify({
          q: identity.normalizedQuery,
          types: [...identity.types].sort(),
          page: identity.page,
          limit: identity.limit,
          scope: identity.scope,
          tasksOnly: identity.tasksOnly,
        }),
      )
      .digest('hex');
    return { key: `${userPrefix}${fingerprint}` };
  }

  private async readCache<T>(key: string): Promise<T | null> {
    try {
      return await this.cache.get<T>(key);
    } catch (error: unknown) {
      this.logger.warn(
        `Search cache read failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        SearchService.name,
      );
      return null;
    }
  }

  private async writeCache(key: string, value: SearchResponseDto): Promise<void> {
    try {
      await this.cache.set(key, value, CACHE_TTL_SECONDS);
    } catch (error: unknown) {
      this.logger.warn(
        `Search cache write failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        SearchService.name,
      );
    }
  }

  private isUsableResponse(value: SearchResponseDto, normalizedQuery: string): boolean {
    return (
      typeof value === 'object' &&
      value !== null &&
      value.normalizedQuery === normalizedQuery &&
      Array.isArray(value.projects) &&
      Array.isArray(value.tasks) &&
      Array.isArray(value.comments) &&
      typeof value.meta?.total === 'number'
    );
  }

  private projectResult(item: ProjectSearchItem) {
    return {
      id: item.id,
      name: item.name,
      description: item.description,
      type: 'project' as const,
    };
  }

  private taskResult(item: TaskSearchItem) {
    return {
      id: item.id,
      title: item.title,
      description: item.description,
      projectId: item.projectId,
      projectName: item.projectName,
      status: item.status,
      type: 'task' as const,
    };
  }

  private commentResult(item: CommentSearchItem) {
    return {
      id: item.id,
      taskId: item.taskId,
      projectId: item.projectId,
      preview: item.preview,
      type: 'comment' as const,
    };
  }
}
