# DelFlow Phase 3 implementation plan

**Document status:** Inspection-stage plan; awaiting explicit approval before any implementation.  
**Prepared:** 2026-11-28.  
**Source of truth:** `C:\Users\Hameed ullah\Downloads\DelFlowSSD.docx.pdf`, SHA-256 `976c270a7d6f5308d1e770980f6bb18be0195b208400d5fabe417a7c36b04c7e`. Decoded evidence: `docs/evidence/PHASE-2-SRS-EXTRACT.txt`.  
**Inspection evidence:** `docs/evidence/PHASE-3-REPOSITORY-INSPECTION.log`.  
**Inherited state:** Phase 1 independent audit remains `NOT ACCEPTED — BLOCKED`; Phase 2 implementation is `ACCEPTED` only on the disposable local stack, with release blockers documented. Phase 3 must not hide, repair by assertion, or reverse either record.

This plan was written only after direct inspection of the monorepo, the original PDF, the decoded SRS text, Prisma schema and migrations, Phase 1/2 reports, backend modules and infrastructure, frontend/BFF code, and current environment capability. No application code has been modified during this inspection stage.

## 1. Verified repository structure and implementation state

### 1.1 Workspace

`E:\DelFlow` is a pnpm workspace with root scripts for `build`, `lint`, `typecheck`, `test`, `test:coverage`, `test:integration`, `test:e2e`, `format:check`, and Docker Compose helpers. It is **not** a Git repository; no commit or history verification is possible.

Existing top-level areas:

- `backend/` — NestJS modular monolith, Prisma schema/migrations, Jest and Supertest tests, worker entrypoint.
- `frontend/` — Next.js 15 App Router, BFF route handlers, React Query, Zustand UI store, Tailwind/Shadcn-style primitives.
- `e2e/` — Playwright specs for Phase 1 and Phase 2.
- `docs/` — architecture, ADRs, API documents, phase reports and evidence logs.
- `docker/`, `docker-compose.yml`, `.env.example`, `scripts/`.

### 1.2 Backend modules and infrastructure

Verified backend modules under `backend/src/modules/`: `attachments`, `auth`, `cache`, `comments`, `email`, `health`, `permissions`, `projects`, `redis`, `roles`, `tasks`, `users`.

Verified infrastructure:

- `backend/src/events/` contains `DomainEvent`, `EventBusService` (`node:events` publish/subscribe) and a global `EventsModule`. Direct inspection and search found **no producers or subscribers** in Phase 1 or Phase 2.
- `backend/src/queues/queue.constants.ts` already defines `email`, `notifications`, `reminders`, `reports`, `imports`, `scheduler`. Only `email` and `scheduler` have active processors today.
- `backend/src/workers/worker.module.ts` registers only `EmailProcessorRegistrar` and `AttachmentCleanupRegistrar`. No repeatable cron registration exists yet.
- `backend/src/modules/email/email-queue.service.ts` already queues password-reset, task-notification and comment-mention jobs with five attempts and exponential 2000 ms backoff.
- `backend/src/modules/tasks/tasks.service.ts` and `backend/src/modules/comments/comments.service.ts` call `EmailQueueService` **directly**; they do not publish domain events.
- `backend/src/common/services/phase2-audit.service.ts` and `auth-audit.service.ts` write sanitized structured logs only. Their source explicitly states they are not the Phase 3 Activity Logs module.
- `backend/src/modules/cache/cache.service.ts` prefixes all keys with `delflow:cache:` and exposes `get`, `set`, `delete`, `exists`. There is no dashboard key or invalidation path.
- Redis cache/queue logical databases are already separated (`REDIS_DB_CACHE=0`, `REDIS_DB_QUEUE=1`) and validated to be different.
- Global guards are `RateLimitGuard`, `JwtAuthGuard`, `PermissionsGuard`, in that order.
- Permission catalog contains user, role, project, task, comment, attachment, report, search and settings keys. It has no notification, activity, dashboard, jobs or failed-notification-admin key.

### 1.3 Database and migrations

`backend/prisma/schema.prisma` currently contains: `User`, `RefreshToken`, `PasswordResetToken`, `Role`, `Permission`, `UserRole`, `RolePermission`, `Project`, `ProjectMember`, `Task`, `TaskComment`, `TaskAttachment` and the four Phase 2 enums.

Verified migrations:

1. `20260101000000_init` — baseline only.
2. `20261127000000_add_phase1_auth` — identity and RBAC tables.
3. `20261128000000_add_phase2_core` — projects, members, tasks, comments, attachment metadata.

There is **no** `notifications`, `audit_logs`, `bullmq_jobs`, `settings`, `NotificationType` or `JobStatus` table/enum in the Prisma schema or migrations.

### 1.4 Frontend and BFF

Verified protected routes under `frontend/src/app/(app)`: `dashboard`, `profile`, `projects`, `roles`, `users`.

Verified current state:

- `frontend/src/app/(app)/dashboard/page.tsx` is a Phase 1 placeholder with static foundation cards; it does not call the API.
- `frontend/src/components/layout/topbar.tsx` has mobile menu, workspace/user text and logout only; it has no notification bell.
- `frontend/src/components/layout/sidebar.tsx` footer still says `Phase 2 · Projects & collaboration`.
- No notification page, notification component, activity timeline, dashboard summary hook/service/schema or chart component exists.
- No charting dependency is installed (`recharts`, `handlebars`, `@nestjs/event-emitter` are absent).
- BFF catch-all routes already exist for `/api/projects`, `/api/tasks`, `/api/comments`, `/api/attachments`, `/api/users`, etc. A new `/api/notifications` and `/api/dashboard` route will follow the same `proxyBff` pattern with CSRF on mutations.
- Existing React Query key factories, Zod envelope parsing, HttpOnly cookie session handling, CSRF handling, skeletons, `ErrorAlert`, `EmptyState`, `Dialog` and toast patterns are reusable.

### 1.5 Test and runtime baseline

- Backend Jest unit tests, `test/setup-env.ts`, Supertest harnesses `phase1-harness.ts` and `phase2-harness.ts`, and Playwright config are already in place.
- Phase 2 final evidence recorded 270 backend + 45 frontend unit tests, 8 backend integration tests, 9 backend security tests, 16 Playwright workflows, ≥80% coverage on new services, and passing lint/typecheck/build/format gates.
- Temporary PostgreSQL (`127.0.0.1:55434`, database `delflow_phase2_test`) and Redis (`127.0.0.1:55891`) listeners from Phase 2 were present during this inspection. They must be re-verified and used only as disposable verification infrastructure; no persistent or production database may be reset.

## 2. SRS-to-code reuse map

| SRS area                 | Existing reusable code                                                                                                      | Verified gap                                                                                                                       |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| §2.11 Notifications API  | Global auth, DTO/validation pipe, response envelope, pagination pattern from `tasks`/`projects`, PrismaService, Redis cache | No notification model, DTOs, service, controller, BFF route or frontend page                                                       |
| §2.12 Activity Logs API  | `ProjectAccessService`, `ProjectPolicyService`, Phase 2 audit call sites, `Phase2AuditService` sanitization logic           | No persistent append-only audit table, activity service, mapping, scoping or read endpoints                                        |
| §2.13/§19 Dashboard      | Existing project/task query filters and Phase 2 frontend primitives                                                         | No summary endpoint, aggregation, cache, charts, activity timeline or notification preview                                         |
| §4 Database              | Existing UUID/snake_case/timestamp conventions and forward-only migration workflow                                          | Need additive migration for `NotificationType`, `JobStatus`, `notifications`, `audit_logs`, `bullmq_jobs` and safe scoping support |
| §6 API design            | `/api/v1` prefix, Swagger decorators, typed exceptions, global error envelope                                               | New endpoint contracts must be documented and generated; inherited dangling Phase 1 refs remain                                    |
| §7/§8/§9 Frontend        | App shell, sidebar, topbar, cards, badges, dialogs, skeleton/error/empty states, React Query, Zod services                  | Dashboard placeholder, no bell/page/timeline/charts                                                                                |
| §10 Backend structure    | Modular monolith, injected services, global `EventBusService`, queues/workers separation                                    | Event seam unused; business modules currently bypass it for notification email                                                     |
| §13 BullMQ               | Queue registry, default job options, worker manager, email processor, attachment cleanup processor                          | No reminder/delayed/fan-out processors, repeatable cron registration, `bullmq_jobs` writes, DLQ or admin failed-job visibility     |
| §14 Redis                | Typed cache and queue clients, separate DB indexes, `CacheService` TTLs                                                     | No per-user dashboard cache or invalidation listeners                                                                              |
| §16 Notification Service | Email queue and adapters, dev mail inbox, template escape helper                                                            | No `NotificationService`, channel abstraction, template renderer, in-app records or event listeners                                |
| §17 Audit module         | Structured audit write hooks in Phase 2 services, correlation ID, sanitizer patterns                                        | No durable audit writes, actor IP capture, read model or human-readable mapping                                                    |
| §20 Standards            | kebab-case files, DTO + class-validator, Zod mirrors, Swagger decorators, structured logs                                   | Must be applied to all new code without rewriting unrelated modules                                                                |

## 3. Missing functionality and integration dependencies

1. **Notification domain seam.** The in-process `EventBusService` exists but is unused. Phase 2 services directly enqueue email jobs. Phase 3 must introduce typed event producers and listeners, then remove the duplicate direct email calls so there is exactly one composition/dispatch path.
2. **Persistent audit storage.** The SRS requires append-only `audit_logs`; current structured logs are not queryable and lack the required schema. Activity feeds cannot be honestly implemented by reading current logs.
3. **Project/task activity scoping.** `audit_logs` has no project column in the SRS. A safe project feed must either resolve task/comment/attachment entity IDs back to projects or add an additive nullable internal scoping column. This is an open interpretation decision (§6 below).
4. **Queue lifecycle.** No jobs are persisted to `bullmq_jobs`; no final-failure recording, DLQ, admin failed-notification view, replay, delayed reminders, stale-job cancellation, daily summary cron or weekly digest scheduler exists.
5. **Dashboard aggregation.** No service computes statistics, recent projects/tasks, charts, notification preview or cross-project timeline. Semantics for open/overdue/week boundaries and recent activity are underspecified in the SRS.
6. **Frontend engagement layer.** No bell, notification center, timeline, dashboard data binding or charts exist.
7. **Template infrastructure.** No Handlebars/MJML dependency exists. Templates must escape untrusted values, produce branded HTML and plain-text fallback, and never expose tokens, storage keys or unsafe links.
8. **Admin permission.** No seeded permission fits failed-job inspection/replay. A minimal non-baseline `jobs:read` and `jobs:retry` permission would flow automatically to `super_admin` through the existing seed.

## 4. Security concerns to enforce during implementation

- Notification ownership must come from `request.user.id`; no client-supplied user ID may scope list, read, read-all or delete.
- `PATCH /notifications/read-all` must be registered/handled before the `:id/read` route pattern.
- Payloads must be allow-listed, typed and free of tokens, secrets, storage keys and unnecessary personal data.
- Mention recipients must be active project members; duplicate mentions and self-mentions must not notify.
- Project/task activity must use Phase 2 `ProjectAccessService`/`ProjectPolicyService`; guessed task IDs must not reveal another project's events.
- Dashboard queries must filter soft-deleted projects/tasks and current membership; cache keys must be per authenticated user.
- Cache invalidation must be event-driven and precise; Redis unavailability must degrade to a cache miss, not a 500.
- Admin failed-job endpoints must require global permissions, redact payloads and allow only idempotent authorized replay.
- Workers must not assume HTTP authorization; every job must re-check task/recipient/project state before dispatch.
- Scheduler repeatable jobs must use stable repeat keys/job IDs so restarts do not duplicate registrations.
- Email templates must escape all user-controlled content and validate action URLs against the configured application base URL.
- Email queued must never be reported as email delivered; real SMTP remains unavailable.

## 5. Environment blockers and evidence boundaries

| Capability            | Verified state                                   | Phase 3 consequence                                                                               |
| --------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Docker / Compose      | CLI unavailable                                  | Compose runtime verification remains blocked; use disposable local Postgres/Redis only            |
| SMTP                  | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` absent | Only simulated development inbox/provider adapter can be verified; real delivery blocked          |
| S3-compatible storage | Endpoint/bucket/keys absent                      | No Phase 3 dependency on real S3; Phase 2 status remains unchanged                                |
| Git                   | CLI present, workspace not a repository          | No commit/history evidence; no commit will be created                                             |
| Phase 1 audit         | `NOT ACCEPTED — BLOCKED`                         | Inherited release blocker remains visible                                                         |
| Phase 2 release       | `BLOCKED`                                        | Phase 3 does not reverse inherited verdicts                                                       |
| `.env`                | Not present; `.env.example` only                 | Use explicit process environment for disposable verification; never create production credentials |

## 6. SRS ambiguities and proposed interpretations

These are **implementation interpretations for approval**, not silently invented requirements.

| ID   | Ambiguity                                                                    | Proposed interpretation                                                                                                                                                                                                                                                 |
| ---- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A-01 | Cache key `dashboard:summary:{userId}` vs `cache:dashboard:summary:{userId}` | Use logical key `dashboard:summary:{userId}` through `CacheService`, whose existing prefix produces Redis key `delflow:cache:dashboard:summary:{userId}`; TTL 60 s                                                                                                      |
| A-02 | “Open tasks” undefined                                                       | Count non-deleted, accessible tasks with `status != done`; include `in_review`                                                                                                                                                                                          |
| A-03 | Overdue semantics undefined                                                  | `dueDate < today` in the user's configured timezone, `status != done`, non-deleted/accessibility enforced                                                                                                                                                               |
| A-04 | “Completed this week” boundary undefined                                     | Week starts Monday 00:00 in the user's timezone; `completedAt >= startOfWeek` and `< startOfNextWeek`                                                                                                                                                                   |
| A-05 | 14-day chart boundary undefined                                              | Inclusive current day and previous 13 days in user timezone, with explicit zero-value days                                                                                                                                                                              |
| A-06 | `notifications` queue purpose conflicts with synchronous in-app writes       | Use `notifications` only for internal fan-out/digest/replay jobs that call `NotificationService`; ordinary event-driven in-app writes stay synchronous                                                                                                                  |
| A-07 | `project_invite` trigger undefined                                           | Emit only from the existing Phase 2 add-member workflow when an actor adds another active user; no token/acceptance flow                                                                                                                                                |
| A-08 | Activity scoping gap                                                         | Add a nullable, internal `project_id` to `audit_logs` as the safest efficient scope key; display mapping continues to use the SRS fields. If approval rejects this additive column, fall back to batched entity-to-project resolution and record the performance caveat |
| A-09 | `bullmq_job_id @unique` can collide across queues                            | Store a stable `${queueName}:${jobId}` value in `bullmqJobId`; document the collision avoidance                                                                                                                                                                         |
| A-10 | Failed-job admin view has no route/permission                                | Add `jobs:read` and `jobs:retry` as non-baseline permissions; expose a minimal admin endpoint with redacted fields and idempotent replay                                                                                                                                |
| A-11 | SRS names Recharts but no chart library is installed                         | Implement accessible dependency-free SVG line and bar charts through a shared `Charts` component; switch to Recharts only if approval requires the literal library                                                                                                      |
| A-12 | Audit action value list is truncated in the PDF                              | Use existing observed actions plus explicitly named Phase 3 actions; unknown actions render a safe generic description                                                                                                                                                  |
| A-13 | Notification hard delete vs soft-delete convention                           | Follow the SRS schema: hard delete with owner enforcement, then invalidate dashboard cache                                                                                                                                                                              |
| A-14 | Daily/weekly cron timezone unspecified                                       | Register stable UTC cron jobs with the exact SRS expressions; user timezone is used for per-user aggregation                                                                                                                                                            |
| A-15 | Weekly report digest is Phase 4                                              | Register the scheduler job only; enqueue a digest marker/no report-generation module; do not implement reports                                                                                                                                                          |

## 7. Implementation sequence (after approval only)

### Step 1 — contracts, schema and permissions

- Add `docs/PHASE-3-REQUIREMENTS-TRACEABILITY.md` mapping and keep it updated with evidence.
- Add a forward-only Prisma migration adding `NotificationType`, `JobStatus`, `Notification`, `AuditLog`, `BullMQJobRecord` and the optional internal activity scope field from A-08.
- Add `User.notifications` and `User.auditLogs` relations; do not edit applied migrations.
- Add `jobs:read` and `jobs:retry` to the permission catalog; rely on existing seeding to grant them to `super_admin`.
- Validate with `prisma validate`, `prisma migrate deploy`, `prisma migrate status` on the disposable database.

### Step 2 — events and notification service

- Add typed event names and payloads under `backend/src/events/`, e.g. `task.assigned`, `task.status_changed`, `comment.mentioned`, `project.member.added`, `notification.created`, `notification.read`, `notification.deleted`.
- Change Phase 2 task/comment/project-member services to publish domain events instead of directly enqueuing notification email; preserve existing behavior and correlation IDs.
- Implement `modules/notification/` with controller, service, DTOs, typed payload mapper, repository access via PrismaService, channel interface, email/in-app channels, template renderer and templates for all five SRS types.
- Implement notification listeners that resolve recipients, validate membership, deduplicate, create in-app records synchronously and enqueue the email companion through `EmailQueueService`.
- Implement required notification routes with strict ownership and idempotent read/read-all/delete behavior.
- Implement due-soon scheduling using `reminders` delayed jobs with stable job IDs, state rechecks and stale-job cancellation.
- Implement daily summary cron and weekly scheduler marker using idempotent repeatable registrations.

### Step 3 — audit and activity

- Add a durable `AuditService.log()` writing append-only rows through Prisma, capturing actor, correlation/request ID, safe IP address, module, action, entity ID and sanitized old/new values.
- Wire it into relevant Phase 2/Phase 3 service mutations without blocking or failing the primary request.
- Implement `modules/activity/` with shared mapping, actor resolution, safe output shaping and pagination.
- Add project and task activity endpoints using Phase 2 membership authorization and stable ordering.
- Ensure no raw audit JSON, password hash, token, secret, storage key or IP address is returned to ordinary members.

### Step 4 — dashboard and cache

- Implement `modules/dashboard/` with aggregation queries, timezone helpers, notification preview and shared activity timeline representation.
- Use `CacheService` with logical key `dashboard:summary:{userId}`, TTL 60 s, and safe cache-miss fallback.
- Add event listeners for `task.*`, `notification.*`, project and membership events to invalidate precise per-user keys; never flush all cache keys.
- Ensure deleted/inaccessible projects and tasks are excluded from every aggregate and list.

### Step 5 — worker/job operations

- Add `BullMQJobRecordingService` to persist waiting/active/completed/failed/delayed transitions.
- Add notification, reminder and scheduler processors/registrars to `WorkerModule`.
- Add a minimal failed-notification admin endpoint with redaction and authorized idempotent replay.
- Record final failures and critical email DLQ events without exposing raw payloads.

### Step 6 — frontend and BFF

- Add BFF catch-all routes for `/api/notifications` and `/api/dashboard`; reuse existing project/task routes for activity subpaths.
- Add Zod schemas/types/services/hooks/query keys for notifications, activity and dashboard.
- Add `NotificationBell` with unread badge, loading/error states and preview popover; implement efficient polling with cleanup, error backoff and immediate refresh after mutations. Do not describe polling as WebSocket/SSE.
- Add `/notifications` page with paginated list, type icons, relative/absolute timestamps, read/unread states, mark-one/read-all/delete, navigation, empty/loading/error/retry states.
- Replace the dashboard placeholder with real statistics cards, accessible SVG charts, recent projects/tasks, notification preview, activity timeline and quick actions routed to existing real workflows.
- Add the reusable `ActivityTimeline` to project details, task details and dashboard.
- Update sidebar footer phase copy without altering unrelated navigation.

### Step 7 — documentation and verification

- Add Swagger decorators/schemas for every new endpoint, including auth, membership requirements, pagination, errors, payload types and multipart state where relevant.
- Regenerate Phase 3 OpenAPI in development mode, preserving Phase 1 and Phase 2 artifacts, then run structural checks.
- Write unit tests for every new service with ≥80% statements/branches/functions/lines.
- Write backend integration and security specs for ownership, BOLA/IDOR, activity scoping, dashboard isolation, cache invalidation, mention non-member rejection, dedupe, template XSS, queue payload redaction, scheduler idempotency and stale reminders.
- Extend Playwright to at least the 18 required workflows, clearly marking SMTP/queue-dependent assertions as simulated when no real provider exists.
- Re-run full affected gates after any defect: unit, coverage, integration, security, lint, typecheck, format, build, OpenAPI and Playwright.
- Produce `docs/PHASE-3-ACCEPTANCE-REPORT.md`, final `docs/PHASE-3-REQUIREMENTS-TRACEABILITY.md` and `docs/PHASE-3-SECURITY-REVIEW.md` using only `ACCEPTED`, `NOT ACCEPTED` or `BLOCKED`.

## 8. Scope boundary

Phase 3 will not implement global/project/task search, reports or exports, settings/preferences, profile changes, new project/task/attachment CRUD, push/SMS, Phase 4 or Phase 5 features. Notification preferences remain deferred to Phase 4 because the SRS places Settings there.

## 9. Approval gate

Implementation starts only after explicit approval of these inspection findings and the interpretation register in §6. Until then, only this plan and the inspection-stage traceability document may be changed.
