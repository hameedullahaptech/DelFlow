# Phase 4 implementation plan — Insight Layer

**Owner authorization:** explicitly granted on 2026-11-29. \n**Authoritative source:** `DelFlowSSD.docx.pdf`, SHA-256 `976c270a7d6f5308d1e770980f6bb18be0195b208400d5fabe417a7c36b04c7e`; verified decode `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt`. \n**Scope:** Reports, Search and Settings only. Phase 5 is not started.

## 1. Current state established before planning

- `E:\DelFlow` is not a Git repository; no branch, commit, push, PR or review state exists.
- Backend has no reports/search/settings modules, controllers, services, DTOs or tests.
- Frontend has no reports route, global search interface or settings route.
- The existing queue constants already define the `reports` queue, but no reports processor is registered.
- The existing permission catalog already reserves `reports:read`, `reports:export`, `search:read`, `settings:read` and `settings:update`; they are currently marked `baseline: false`.
- There is no `Setting` model and no PostgreSQL full-text/GIN index. The missing GIN index is the previously recorded `DEV-08` deferral.
- Storage, cache, queue recording, audit, notification and BFF proxy conventions already exist and will be reused.
- Historical Phase 1/2/3 verdicts remain: Phase 1 `PARTIALLY ACCEPTED` / release `BLOCKED`; Phase 2 functional `ACCEPTED`, overall SRS `PARTIALLY ACCEPTED`, release `BLOCKED`; Phase 3 `ACCEPTED ON DISPOSABLE LOCAL STACK`, release `BLOCKED`.

Detailed inspection evidence:

- `docs/evidence/PHASE-4-INITIAL-REPOSITORY-INSPECTION-20261129.md`
- `docs/evidence/PHASE-4-SRS-REQUIREMENT-EXTRACT-20261129.md`
- `docs/evidence/PHASE-4-FRONTEND-INSPECTION-20261129.md`
- `docs/evidence/PHASE-4-DEPENDENCY-AVAILABILITY-20261129.md`

## 2. Source-inconsistency policy

1. §2.14 says global search covers projects, tasks and comments; §18 names only task title/description and project name; §4.9's GIN expression covers only task title/description; §6.6's example returns only `tasks[]` and `projects[]`. Phase 4 implements **comment search** because §2.14 is the functional scope, adds a comment GIN index and a `comments[]` result group, and records the detailed-design omission as an unresolved source inconsistency.
2. §14 gives `search:{queryHash}` while §18 requires caching per `(userId, normalizedQuery)`. Phase 4 uses `search:{hash(userId, normalizedQuery, scope, filters)}` under the existing `delflow:cache:` prefix. This preserves the §14 key family while satisfying §18 isolation.
3. §18 supplies no explicit routes for project/task search. Phase 4 uses `GET /projects/:projectId/search` and `GET /projects/:projectId/tasks/search`, both membership-scoped, as narrow variants of `GET /search`.

## 3. Database plan

Forward-only migration only; applied migrations are never edited. Target must be a fresh disposable database before any migration command.

- Add `ReportExport` table with requester, project, format, normalized filters, deterministic idempotency key, status, row count, storage key, error and expiry. This is requester-scoped status/result metadata; `bullmq_jobs` remains the authoritative queue-state mirror.
- Add `Setting` table matching SRS §4.17: `scope`, nullable `user_id`, `key`, JSONB `value`, timestamps, unique `(scope, user_id, key)`. Add a partial unique index for system-scope keys because PostgreSQL treats multiple `NULL` user IDs as distinct.
- Add `report_ready` to the `NotificationType` enum for the required “notification when ready”.
- Add GIN indexes matching exact search expressions:
  - task title/description,
  - project name,
  - comment content.
- Keep `tasks.due_date` as a calendar date. Do not change Phase 3 columns.

## 4. Backend plan

### Reports

- New `modules/reports/`: controller, service, DTOs, worker-safe generator and module.
- `GET /projects/:id/reports/summary`: project member authorization via `ProjectAccessService`; metrics derived from real `Task`, `Project` and `AuditLog` rows.
- `POST /projects/:id/reports/export`: validates access, creates a durable `ReportExport` row, enqueues through `QueueRegistryService.add()` so `bullmq_jobs` is written, and returns requester-safe job status. Duplicate identical active requests return the existing export.
- `GET /reports/exports/:jobId`: requester-only status; `GET /reports/exports/:jobId/download`: requester-only binary download. Storage keys, internal paths and error traces are never returned.
- Register a `reports` processor in the worker process. The processor recomputes data from the database, writes CSV or a minimal text PDF, stores bytes through `StorageService`, marks completion/failure, records failure through the existing worker manager/DLQ path, and writes a `report_ready` in-app notification directly in the worker so it does not depend on process-local events.

### Search

- New `modules/search/`: controller, `SearchService.search()` façade, `PostgresSearchService` provider, DTOs, cache listener and module.
- `GET /search?q=...`, `GET /projects/:projectId/search`, `GET /projects/:projectId/tasks/search`.
- Parameterized raw SQL with `websearch_to_tsquery`, matching the GIN index expressions, excluding soft-deleted rows and joining `ProjectMember` for authorization.
- Grouped, bounded, paginated results with `projects`, `tasks` and `comments`.
- User-scoped cache with 30-second TTL and invalidation on task/project/comment/membership changes.

### Settings

- New `modules/settings/`: controller, service, DTOs and module.
- `GET/PATCH /settings/me`: authenticated, user-scoped, explicit whitelist for notification preferences, theme and defaults.
- `GET/PATCH /settings/system`: `settings:read` / `settings:update` enforced server-side; no secrets, environment variables or privilege-escalating keys.
- Upsert with unique-key conflict handling and durable audit logging.

## 5. Frontend plan

- Reports: `/projects/[projectId]/reports` route, `ReportsView`, `ReportFilterForm`, charts using existing `BarChart`/`LineChart`, export status polling and download action.
- Search: topbar trigger using the existing dialog/popover accessibility pattern, debounced TanStack Query search, grouped navigation, safe text rendering, plus dedicated search calls in the project task filter and Kanban quick filter.
- Settings: `/settings` route with accessible tabs and React Hook Form + Zod forms for notification preferences, theme and defaults; system tab visible only with `settings:read`/`settings:update`.
- Add services, Zod schemas, types, query keys and BFF proxy routes for `search`, `reports` and `settings`.
- Add Jest component/service/hook/schema tests and a Playwright Phase 4 spec.

## 6. Verification plan

Run and record, without claiming unexecuted results:

- backend lint, typecheck, unit tests, coverage, build;
- frontend lint, typecheck, unit tests, build;
- Prisma validate/generate and forward migration deployment on a fresh disposable database only;
- backend integration/security E2E on disposable databases;
- OpenAPI generation/validation;
- Playwright E2E against a disposable local stack;
- repo-wide format check, reporting any out-of-scope failures honestly.

External infrastructure (real SMTP, S3, Docker production images, TLS, p95) remains a limitation and is not simulated as production verification.

## 7. Change-control rules

- No Phase 5 feature.
- No unrelated Phase 1/2/3 refactoring.
- No edit to `docs/PHASE-1-2-*` or `docs/PHASE-3-*`.
- No commit, push, PR or review state.
- No destructive database operation against an existing database.
