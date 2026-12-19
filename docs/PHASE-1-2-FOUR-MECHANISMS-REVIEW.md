# Phase 1 + Phase 2 four strict SRS mechanisms review

**Review date:** 2026-11-29  
**Authoritative SRS:** `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt`, decoded from SHA-256 `976c270a7d6f5308d1e770980f6bb18be0195b208400d5fabe417a7c36b04c7e`.  
**Scope:** the four mechanisms that were previously open as strict-SRS gaps. Phase 3 documents were not modified and Phase 4 remains on hold.

Each decision below uses exactly one required label: `IMPLEMENT REQUIRED SRS MECHANISM`, `ACCEPTABLE IMPLEMENTATION VARIATION — EVIDENCE REQUIRED`, `PARTIALLY COMPLIANT — REMEDIATION REQUIRED`, `NON-COMPLIANT — RELEASE BLOCKER`, or `REQUIRES EXPLICIT RELEASE-OWNER APPROVAL`.

## 1. Dead-letter queue

### Exact SRS wording

- `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt:268–269`: “BullMQ jobs use exponential backoff retry (Section 13) and move to a dead-letter queue after exhausting retries, with an alert logged.”
- `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt:669–673`: “Default job options: attempts: 5, backoff: { type: 'exponential', delay: 2000 }. On final failure, BullMQ marks the job failed; a listener writes it to bullmq_jobs with status = 'failed' and the error message, and (for critical queues like email) publishes to a dead-letter queue for manual inspection/replay via an admin endpoint.”

### Implementation inspection

- `backend/src/queues/dead-letter.service.ts` creates a dedicated `dead-letter` BullMQ queue with `attempts: 1` and no automatic consumer.
- `backend/src/queues/queue.constants.ts` adds `DEAD_LETTER_QUEUE` while leaving `ALL_QUEUE_NAMES` and the six production queue names unchanged.
- `backend/src/queues/worker-manager.service.ts` publishes only when `attempts >= job.opts.attempts`; non-terminal failures remain `delayed`. It records `JobStatus.failed` in `bullmq_jobs`, publishes the terminal failure, logs an alert, and rethrows the original error. If publication fails, that secondary failure is logged and does not replace the original job failure.
- Publication uses a stable BullMQ `jobId` of `${sourceQueue}:${sourceJobId}` and bounded, redacted data from `redactJobPayload`. A separate `replayPayload` keeps recipient identifiers for the existing authorized replay path while excluding credentials and storage keys.
- `backend/src/modules/jobs/jobs.controller.ts` adds `GET /admin/jobs/dead-letter`, guarded by `jobs:read`, returning redacted inspection data only. Replay remains `POST /admin/jobs/:id/retry`, backed by `bullmq_jobs`.
- `RETRYABLE_QUEUES` remains exactly `['email', 'notifications', 'reminders', 'scheduler']`; no dead-letter queue worker or automatic replay path was registered.
- Tests in `backend/test/phase3-queue-audit.spec.ts` and `backend/test/queue-infrastructure.spec.ts` cover terminal-versus-non-terminal publication, bounded redaction, stable idempotency keys, publication-failure behavior, admin inspection redaction, retained six-queue registry, and unchanged retry defaults.

### Impact assessment

The change is additive. No existing queue, job name, processor, retry policy, retry endpoint, or `RETRYABLE_QUEUES` entry was changed. Terminal failures are now durably visible in `bullmq_jobs` and additionally in a dedicated inspection queue; no worker consumes that queue and replay remains an explicit admin action. Recipient addresses and secrets are excluded from the admin inspection view; bounded data limits storage growth. The secondary alert satisfies the SRS alert requirement without masking the original failure.

**Decision label: `IMPLEMENT REQUIRED SRS MECHANISM`**

## 2. Timestamp semantics

### Exact SRS wording

- `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt:288–292`: “All tables use uuid primary keys (gen_random_uuid(), via the pgcrypto extension), created_at / updated_at timestamps (managed by Prisma @updatedAt), and soft delete (deleted_at) where the row represents a user-owned entity that must be recoverable/auditable.”
- `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt:347`: users use `last_login_at timestamptz nullable`, `created_at timestamptz default now()`, `updated_at timestamptz`, `deleted_at timestamptz nullable`.
- `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt:374`: projects use `created_at / updated_at / deleted_at timestamptz`.
- `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt:393`: tasks use `due_date date nullable`, `completed_at timestamptz nullable`, `created_at / updated_at / deleted_at timestamptz`.

### Implementation inspection

- `backend/prisma/schema.prisma` adds `@db.Timestamptz` to every absolute-instant field in the Phase 1/2 models and leaves `Task.dueDate` as `@db.Date`.
- `backend/prisma/migrations/20261129123000_align_phase1_2_instants_and_partial_indexes/migration.sql` is a new forward-only migration. It converts legacy naive `TIMESTAMP(3)` values with `AT TIME ZONE 'UTC'`, sets `SET TIME ZONE 'UTC'` in the migration session, and changes no `ROW`, table, constraint, or migration-history record.
- Phase 3 `timestamptz` columns are deliberately not part of the conversion. `tasks.due_date` remains a calendar `DATE`; no local wall-clock value is substituted for an instant.
- `ClockService`, `@updatedAt`, database defaults, ISO-8601 output, IANA timezone preference, and cron `tz: 'UTC'` behavior are unchanged.

### Impact assessment

Storage semantics are aligned with the SRS without changing application behavior. Existing naive instants are interpreted as the UTC instants they represented under the verified session time zone; calendar dates remain calendar dates; timezone preferences remain strings used only for derived wall-clock views. The migration is additive/forward-only, has no down migration, and does not rewrite applied history.

**Decision label: `IMPLEMENT REQUIRED SRS MECHANISM`**

## 3. Partial indexes

### Exact SRS wording

- `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt:348–349`: users require “index on deleted_at (partial index WHERE deleted_at IS NULL)”.
- `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt:375`: projects require “partial index on deleted_at IS NULL”.
- `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt:253–254`: “Database indexes on all foreign keys and frequently filtered columns”.

### Implementation inspection

The same forward migration adds six individually named SQL-only partial indexes:

- `users_deleted_at_is_null_idx` on `users (deleted_at) WHERE deleted_at IS NULL`
- `users_is_active_deleted_at_is_null_idx` on `users (is_active, deleted_at) WHERE deleted_at IS NULL`
- `projects_deleted_at_is_null_idx` on `projects (deleted_at) WHERE deleted_at IS NULL`
- `tasks_deleted_at_is_null_idx` on `tasks (deleted_at) WHERE deleted_at IS NULL`
- `task_comments_deleted_at_is_null_idx` on `task_comments (deleted_at) WHERE deleted_at IS NULL`
- `task_attachments_deleted_at_is_null_idx` on `task_attachments (deleted_at) WHERE deleted_at IS NULL`

No existing plain index, unique email constraint, foreign key, or other index is dropped or rewritten. Prisma cannot express partial-index predicates, so these remain SQL-only in the new migration; no blanket conversion of unrelated indexes was attempted.

### Impact assessment

All active-row reads already use `deletedAt: null`, matching the partial predicates. The new indexes add active-row access paths without removing any existing access path, so soft-delete, restore, uniqueness, and deleted-row audit lookups are not narrowed. Query plans, index predicates, soft-delete/restore behavior, and email uniqueness are verified against a fresh disposable database; see the evidence index below.

**Decision label: `IMPLEMENT REQUIRED SRS MECHANISM`**

## 4. `common/` boundary

### Exact SRS wording

- `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt:277–280`: “One module = one bounded context; modules communicate via injected services or a lightweight in-process EventEmitter … Shared code lives in common/ (Section 10), imported by any module, never the reverse.”
- `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt:603–608`: “common/ — Nothing here knows about a specific business domain (no “Task” imports); if it needs domain knowledge, it belongs in a modules/\* folder instead.”

### Implementation inspection

- New neutral contracts live under `backend/src/common/contracts/`: `permission.contract.ts`, `cache.port.ts`, `identity.port.ts`, `health.contract.ts`.
- `JwtAuthGuard` and `RateLimitGuard` now depend on injected neutral ports (`AUTH_IDENTITY_PORT`, `PERMISSION_LOOKUP_PORT`, `REDIS_CACHE_PORT`) instead of importing `UsersService`, `PermissionsService`, or `RedisService`.
- `RequirePermissions`, `PermissionsGuard`, and `AuthenticatedUser` use the neutral `PermissionKey` contract. Business modules still use their narrower module-owned catalog type.
- `redis-health.util.ts` uses the neutral dependency-health result contract; `src/health/health.types.ts` re-exports it.
- `CommonModule` no longer imports business modules. `UsersModule`, `PermissionsModule`, and `RedisModule` export their services under the neutral tokens; they are global modules, so the existing DI graph is preserved without a `common/ → modules/*` dependency.
- `backend/src/workers/worker.module.ts` imports `PermissionsModule` and `UsersModule` in the composition root so the neutral auth/permission tokens are available to the worker DI graph. A browser runtime check exposed this missing provider after the initial refactor; it was fixed and re-verified rather than hidden.
- `backend/test/common-boundary.spec.ts` mechanically scans every TypeScript file under `src/common` and fails on any relative import into `modules/`, `health/`, or a module-owned permission catalog, on a `CommonModule` business-module `imports` entry, and on omission of the neutral port provider modules from the worker composition root.

### Impact assessment

No business rule moved into `common/`, no guard behavior changed, and no controller, DTO, service method, or response contract was refactored. The only production change is how existing services are injected: through neutral tokens instead of class imports. Guard, worker-module, application-module, and boundary tests plus typecheck, lint, build, and unit suites verify the rewiring.

**Decision label: `IMPLEMENT REQUIRED SRS MECHANISM`**

## 5. Verification evidence index

- Dependency production audit: `docs/evidence/PHASE-1-2-REMEDIATION-FINAL-PRODUCTION-AUDIT-20261129.log` and `.json`; fresh post-implementation recheck: `docs/evidence/PHASE-1-2-REMEDIATION-FINAL-PRODUCTION-AUDIT-AFTER-WORKER-FIX-20261129.log` and `.json` (exit `0`, `0` advisories, `319` production dependencies).
- Lint/typecheck/unit/coverage/build: `docs/evidence/PHASE-1-2-REMEDIATION-FINAL-LINT-20261129.log`, `...FINAL-TYPECHECK-20261129.log`, `...COMMON-DLQ-UNIT-TESTS-20261129.log`, `...FINAL-FRONTEND-TESTS-20261129.log`, `...FINAL-COVERAGE-20261129.log`, `...FINAL-BUILD-20261129.log`.
- Post-DI-fix backend gates: `docs/evidence/PHASE-1-2-REMEDIATION-WORKER-DI-LINT-20261129.log`, `...WORKER-DI-TYPECHECK-20261129.log`, `...WORKER-DI-UNIT-20261129.log` (24 suites / 352 tests), `...WORKER-DI-BUILD-20261129.log`, and `...WORKER-DI-FORMAT-20261129.log`; all exit `0`.
- Source/document formatting: `docs/evidence/PHASE-1-2-REMEDIATION-FINAL-FORMAT-FIX-20261129.log` and `...DOC-FORMAT-FIX-FINAL-20261129.log`. Repository-wide formatting remains red on untouched Phase 3 documents and raw evidence files, as recorded in `docs/evidence/PHASE-1-2-REMEDIATION-FORMAT-CHECK-ROOT-AFTER-DOC-FIX-20261129.log`.
- Prisma validation/generation: `docs/evidence/PHASE-1-2-REMEDIATION-PRISMA-VALIDATE-20261129.log`, `...PRISMA-GENERATE-20261129.log`.
- Disposable database target inspection: `docs/evidence/PHASE-1-2-REMEDIATION-DB-TARGET-INSPECTION-20261129.log`.
- Migration deploy/status, catalog, index predicates, query plans, soft-delete/restore and uniqueness verification: recorded in the evidence files listed in `docs/evidence/PHASE-1-2-REMEDIATION-DB-VERIFICATION-INDEX-20261129.md`.
- Fresh Phase 1/2 backend E2E: `docs/evidence/PHASE-1-2-REMEDIATION-PHASE1-FULL-E2E-20261129.log` (15/15) and `PHASE-1-2-REMEDIATION-PHASE2-E2E-20261129.log` (17/17).
- Fresh browser stack and final full browser run: `docs/evidence/PHASE-1-2-REMEDIATION-BROWSER-RETRY-DB-SETUP-20261129.log`, `...BROWSER-RETRY-API-FINAL-20261129.log`, `...BROWSER-RETRY-WORKER-FINAL-20261129.log`, `...BROWSER-WEB-20261129.log`, `...BROWSER-RUNTIME-HEALTH-20261129.log`, and `...PLAYWRIGHT-RETRY-20261129.log` (24/24). The first run (`...PLAYWRIGHT-20261129.log`) failed 5/24 on the disposable rate limiter and is retained for transparency. Disposable stack cleanup is recorded in `...CLEANUP-20261129.log`.
