# DelFlow Phase 4 security review — Insight Layer

**Verification window:** 2026-11-29  
**Scope:** Phase 4 Reports, Search and Settings backend modules, frontend routes/components, BFF proxies, database migration, BullMQ report queue, PostgreSQL FTS, Redis cache, audit and notification boundaries.  
**Source of truth:** original `DelFlowSSD.docx.pdf`, SHA-256 `976c270a7d6f5308d1e770980f6bb18be0195b208400d5fabe417a7c36b04c7e`; verified decode `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt`.  
**Related records:** [PHASE-4-IMPLEMENTATION-PLAN.md](PHASE-4-IMPLEMENTATION-PLAN.md), [PHASE-4-REQUIREMENTS-TRACEABILITY.md](PHASE-4-REQUIREMENTS-TRACEABILITY.md), [PHASE-4-ACCEPTANCE-REPORT.md](PHASE-4-ACCEPTANCE-REPORT.md), [PHASE-3-SECURITY-REVIEW.md](PHASE-3-SECURITY-REVIEW.md).

> **Inherited verdicts are unchanged.** Phase 1 remains **NOT ACCEPTED — BLOCKED**. Phase 2 release remains `BLOCKED`. Phase 3 remains `ACCEPTED ON DISPOSABLE LOCAL STACK` with release `BLOCKED`. This review does not reverse, supersede or satisfy those gates.

**Out of scope:** Phase 5, profile changes, new project/task/attachment CRUD beyond browser test setup, multi-tenancy, Elasticsearch/OpenSearch, push and SMS. No `docs/PHASE-1-2-*` or `docs/PHASE-3-*` file was modified.

## 1. Security decision table

Decision verdict values are limited to `ACCEPTED`, `NOT ACCEPTED` and `BLOCKED`. Requirement-level `PARTIALLY VERIFIED` statuses are recorded separately in §1.1.

| Decision area                                       | Verdict        | Basis or limitation                                                                                                                                                                                                                       |
| --------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inherited Phase 1 independent audit acceptance      | `NOT ACCEPTED` | The inherited audit verdict is **NOT ACCEPTED — BLOCKED**; its open findings are not closed by Phase 4.                                                                                                                                   |
| Inherited Phase 1/2 live verification prerequisites | `BLOCKED`      | Phase 4 did not reverse the inherited live-verification, Docker, SMTP or Git prerequisites.                                                                                                                                               |
| Inherited Phase 2 release acceptance                | `BLOCKED`      | Phase 4 adds no evidence that reverses the inherited Phase 2 release gate.                                                                                                                                                                |
| Inherited Phase 3 release acceptance                | `BLOCKED`      | CH-04, CH-05, SCH-02 and DASH-03 remain recorded; Phase 4 does not close them.                                                                                                                                                            |
| Phase 4 authn/authz controls                        | `ACCEPTED`     | Global guard order is unchanged; all nine required endpoints require authentication, and settings/system plus report/search project routes enforce permissions or project access server-side.                                             |
| Input validation and payload allow-listing          | `ACCEPTED`     | Reports, search and settings DTOs use whitelist/forbid-non-whitelisted validation, UUID pipes, bounded pagination, typed enums and whitelisted setting keys.                                                                              |
| Report requester scoping and binary download        | `ACCEPTED`     | Status and download are filtered by requester ID; outsider requests return 404. No storage key or internal path is returned in JSON; binary bytes bypass the success envelope only.                                                       |
| Search membership scoping and SQL safety            | `ACCEPTED`     | All result queries join active project memberships, exclude soft-deleted rows and use parameterized Prisma SQL. Injection input returns no rows; outsider project search returns 403.                                                     |
| Settings user/system isolation                      | `ACCEPTED`     | User settings are owner-scoped; system settings require `settings:read`/`settings:update`. Updating one scope does not alter the other.                                                                                                   |
| Redis cache isolation and invalidation              | `ACCEPTED`     | Search keys are user-scoped under the existing `delflow:cache:` prefix with TTL at most 30 seconds; two users produce distinct prefixes. Cache failure degrades to a fresh query; prefix invalidation is verified.                        |
| Queue, storage and audit boundaries                 | `ACCEPTED`     | Exports are enqueued through `QueueRegistryService`, mirrored in `bullmq_jobs`, written through `StorageService`, and audited with changed keys only. Worker notifications are written directly, not through process-local API listeners. |
| Frontend/BFF security conventions                   | `ACCEPTED`     | Axios remains confined to frontend services; BFF writes retain CSRF and server-attached bearer tokens; HttpOnly cookie handling and success/error envelope parsing are unchanged.                                                         |
| Full combined backend E2E                           | `BLOCKED`      | The inherited Phase 1 harness reset deletes users before project owner rows, producing a foreign-key error. The Phase 4 suite passes; the combined command exits `1`.                                                                     |
| Real SMTP delivery verification                     | `BLOCKED`      | No SMTP credentials are configured. `report_ready` in-app notification is verified; real email delivery is not.                                                                                                                           |
| S3-compatible storage verification                  | `BLOCKED`      | No S3 endpoint or credentials are configured. Local storage and requester-only backend download are verified, not production object storage.                                                                                              |
| Compose/container runtime verification              | `BLOCKED`      | `docker` and `docker-compose` are unavailable; no container image or TLS/reverse-proxy runtime was exercised.                                                                                                                             |
| Git history/commit verification                     | `BLOCKED`      | `E:\DelFlow` is not a Git repository; no commit, signature, push, PR or review history exists, and none was created.                                                                                                                      |
| OpenAPI documentation integrity                     | `BLOCKED`      | Phase 4 document has 85 references and zero unresolved component references, but inherited Phase 1–3 documents each retain nine unresolved references.                                                                                    |
| Repository formatting gate                          | `BLOCKED`      | Final `format:check` exit `1` due to eight inherited out-of-scope files; all Phase 4 files are formatted.                                                                                                                                 |
| Overall release security acceptance                 | `BLOCKED`      | Blocked by inherited Phase 1/2/3 gates, the failing combined legacy E2E command, absent SMTP/S3 infrastructure, unavailable Compose runtime, absent Git history and inherited documentation/formatting gaps.                              |

No verified, unfixed Phase 4 security failure was found in the reviewed scope. `BLOCKED` rows reflect inherited, environmental or external prerequisites, not a claim that an exploit succeeded.

### 1.1 Partially verified requirements

| Requirement | Status               | Qualification                                                                                                                                                                                              |
| ----------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RPT-06      | `PARTIALLY VERIFIED` | Queue enqueue, `bullmq_jobs` mirror, deterministic CSV/PDF serializers and direct generation are verified. Real distributed worker execution and an external CSV/PDF writer dependency were not exercised. |
| RPT-10      | `PARTIALLY VERIFIED` | Waiting job state, job name and existing worker failure paths are verified. A separate named DLQ transport and real SMTP failure-to-DLQ behavior were not added or exercised.                              |
| RPT-11      | `PARTIALLY VERIFIED` | `report_ready` in-app notification, requester-only download and local storage are verified. Real S3-compatible storage and SMTP delivery are unavailable.                                                  |

## 2. In-scope control evidence

### 2.1 Authentication, authorization and guard order

- The inherited global guard order `RateLimitGuard` → `JwtAuthGuard` → `PermissionsGuard` is unchanged. No Phase 4 route bypasses authentication.
- Reports summary/export require project access through `ProjectAccessService`; the integration suite asserts 401 without a token and 403 for an outsider.
- Project and task search variants call `assertMember()` before querying; an outsider receives 403 for `/projects/:projectId/search`.
- `reports:read`, `reports:export` and `search:read` are baseline permissions. `settings:read` and `settings:update` are non-baseline permissions and are enforced by `@RequirePermissions()` on `/settings/system`.
- Negative cases are asserted in `docs/evidence/PHASE-4-BACKEND-E2E-20261129.log`.

### 2.2 Input validation and allow-listing

- Report DTOs validate `from`/`to` as ISO dates, `format` as `csv|pdf`, task status/priority filters and an optional UUID assignee. Invalid input returns typed 400 responses.
- Search DTOs bound `page` and `limit`, constrain `type` to `task|project|comment` and reject invalid pagination. The empty query path is disabled in the UI and validated at the API boundary.
- Settings DTOs use class-validator whitelisting and forbid unknown properties. `theme`, `taskView`, `pageSize`, notification booleans and nested objects are typed; invalid `theme` and unknown `password` keys return 400.
- UUID path parameters use `ParseUUIDPipe` on project, export and settings-adjacent routes where applicable.
- All API responses continue to use the inherited success/error envelope. The only exception is the binary report download route, which is marked `@SkipResponseWrap()` so the global envelope cannot corrupt file bytes.

### 2.3 Reports ownership, queue and storage boundary

- `ReportExport` stores `requestedById`, `projectId`, normalized filters, format, status, row count, storage key and error. Status and download lookups are filtered by both job ID and requester ID; guessing an export owned by another user produces 404.
- `POST /projects/:projectId/reports/export` always enqueues through `QueueRegistryService.add()`, producing a `bullMQJobRecord` with queue `reports`, job name `generate-export` and status `waiting`. The response exposes job ID, status, format, project ID, timestamps, row count, download URL and error message only.
- `ReportExportRegistrar` is registered in `worker.module.ts`, not the API module, preserving worker separation. The processor calls `ReportsService.generate()` and writes completion/failure state directly in the worker process.
- CSV and PDF bytes are deterministic in-repo serializers. No user-controlled formula, shell command, external converter or file path is used; object content is written through `StorageService`.
- The requester-only download route verifies the `ReportExport` owner before reading storage, sets `Content-Disposition` and returns bytes. Status JSON never includes the storage key or internal path.
- On completion, the worker writes a `report_ready` in-app notification with `reportExportId` and `reportFormat`; the integration suite asserts both. No email delivery is claimed.

### 2.4 Search SQL safety and tenancy

- `PostgresSearchProvider` uses Prisma `Prisma.sql` templates with bound parameters for user ID, normalized query, project scope, limit and offset. No user input is interpolated into SQL text.
- The query shape matches the migration GIN expression vectors for task title/description, project name and comment content. Index presence is recorded in `docs/evidence/PHASE-4-DATABASE-GATES-20261129.log`.
- Every project, task and comment query joins `project_members` for the authenticated user and requires an active, non-deleted user. Soft-deleted projects, tasks and comments are excluded.
- The global query `"' OR 1=1 --"` returns no projects or tasks, demonstrating that the parameterized `websearch_to_tsquery` input is not executable SQL.
- Narrow routes call `ProjectAccessService.assertMember()` before delegating to the same `SearchService.search()` façade. Task-only search returns tasks and no projects or comments.

### 2.5 Search cache isolation and invalidation

- Cache keys use `search:${sha256(userId).slice(0,16)}:${sha256(fingerprint)}` under the existing `delflow:cache:` prefix. The fingerprint includes normalized query, sorted types, page, limit, scope and `tasksOnly`.
- The integration suite observes two distinct user prefixes, at least one key per user and TTL `0 < ttl <= 30`. Cache reads and writes catch Redis errors and fall back to a fresh database search rather than serving another user's data.
- `invalidateCache()` uses cursor-based prefix deletion and removes all `search:` keys. The search cache listener is registered for relevant project, task, comment and membership events. Process-local event delivery is a limitation: a write occurring only in another process still relies on the 30-second TTL unless it directly invalidates the cache.

### 2.6 Settings isolation, RBAC and audit redaction

- `/settings/me` reads and patches rows with `scope = user` and `userId = currentUser.id`. `/settings/system` reads and patches rows with `scope = system` and a NULL user ID; a partial unique index prevents duplicate system keys.
- A member's user update does not change system settings, and an admin's system update does not change the member's theme; both assertions are in the integration evidence.
- `SettingsService` publishes `DOMAIN_EVENTS.AUDIT_RECORDED` with changed key names only. The integration suite finds two settings audit rows and verifies that the serialized rows do not contain a rejected secret value.
- No secrets, environment variables, roles, permissions or privilege-escalating keys are accepted by the settings whitelist.

### 2.7 Frontend and BFF boundary

- Phase 4 API calls remain in `frontend/src/services/`; components consume TanStack Query hooks and Zod-validated responses.
- BFF routes proxy cookies and CSRF using the inherited session helper. Writes require the double-submit CSRF header, and the bearer token is attached server-side rather than stored in browser JavaScript.
- Search results render plain text through React; no `dangerouslySetInnerHTML` or URL from search payload is used for navigation. Links are constructed from known local routes and validated IDs.
- Browser evidence uses a disposable admin account and password supplied through environment variables, not a production credential.
- Final review corrected the project quick filter from an invalid `limit=100` to the DTO-compliant `limit=50`; the browser suite now asserts that the scoped `/api/search` request returns 200 and includes the created project. No cross-user or out-of-scope result was accepted.

### 2.8 External delivery and storage verification

- Production environment validation still requires SMTP host/from settings and rejects development mail in production. No real SMTP host, user, password or from address is configured here; therefore real delivery and provider response handling are not verified.
- `StorageService.signedUrl()` returns `null` for local storage, which is why the authenticated backend download route is authoritative. No S3 endpoint or credentials are configured, so no real object-storage operation was performed.
- Docker/Compose, TLS/reverse-proxy and container runtime verification remain unavailable.

## 3. Verification evidence present

- `docs/evidence/PHASE-4-INITIAL-REPOSITORY-INSPECTION-20261129.md` — pre-implementation repository and source inspection.
- `docs/evidence/PHASE-4-SRS-REQUIREMENT-EXTRACT-20261129.md` — SRS requirement extract and source inconsistencies.
- `docs/evidence/PHASE-4-DATABASE-GATES-20261129.log` — Prisma validate/generate/deploy/status on a fresh disposable database and confirmation of Phase 4 schema objects.
- `docs/evidence/PHASE-4-BACKEND-UNIT-DIRECT-20261129.log` — 25 suites / 378 backend unit tests passed.
- `docs/evidence/PHASE-4-BACKEND-TESTS-20261129.log` — backend unit and coverage execution, including Phase 4 files.
- `docs/evidence/PHASE-4-BACKEND-E2E-20261129.log` — six Phase 4 integration/security tests passed.
- `docs/evidence/PHASE-4-BACKEND-E2E-ALL-SILENT-20261129.log` — full combined legacy E2E failure; Phase 4 suite passed, inherited Phase 1 harness failed.
- `docs/evidence/PHASE-4-FRONTEND-GATES-20261129.log` and `docs/evidence/PHASE-4-FRONTEND-TESTS-20261129.log` — frontend lint/typecheck/build and 21 suites / 68 tests passed.
- `docs/evidence/PHASE-4-PLAYWRIGHT-STACK-20261129.log` and `docs/evidence/PHASE-4-PLAYWRIGHT-20261129.log` — disposable browser stack preparation and one passing browser workflow.
- `docs/evidence/PHASE-4-OPENAPI-GATE-20261129.log` — generation, required-path validation and contract structure scan.
- `docs/evidence/PHASE-4-FORMAT-CHECK-FINAL-20261129.log` — final repository formatting result with eight inherited out-of-scope failures.

This review did not intentionally change service state outside the disposable test databases and temporary listeners. The recorded evidence contains no destructive migration against a shared or production database; the frozen logs do not independently establish the absence of all commands outside the recorded evidence.

## 4. Inherited OpenAPI documentation gap

The Phase 4 generated contract contains 51 paths, 85 unique component schema references and zero unresolved references. The archived `docs/api` inherited contracts remain unchanged: `phase-1-openapi.json` has 19 references with 9 unresolved, `phase-2-openapi.json` has 40 with 9 unresolved and `phase-3-openapi.json` has 58 with 9 unresolved. The inherited names are `AuthResponseDto`, `DevelopmentMailResponseDto`, `HealthResponseDto`, `MessageResponseDto`, `PermissionResponseDto`, `RoleListResponseDto`, `RoleResponseDto`, `UserListResponseDto` and `UserResponseDto`. Older Phase 1/2 records describe a separate evidence artifact as fixed; that is a wording/artifact difference in inherited records, not a contradiction in the measured Phase 4 result. The Phase 4 document does not close the inherited documentation blocker.

## 5. Residual risk and final security position

- **Infrastructure:** real SMTP delivery, S3-compatible storage, Docker/Compose and production TLS/reverse-proxy verification remain `BLOCKED`.
- **History:** `E:\DelFlow` is not a Git repository, so commit signing, review history and Conventional Commit verification cannot be established. No commit was created.
- **Inherited gates:** Phase 1 remains **NOT ACCEPTED — BLOCKED**; Phase 2 and Phase 3 releases remain `BLOCKED`. Phase 4 does not reverse them.
- **Combined E2E:** the inherited Phase 1 harness reset failure remains visible; the Phase 4 suite passes independently.
- **Documentation/formatting:** phase-1–3 OpenAPI references and eight inherited formatting failures remain open.
- **Verdict:** Phase 4 implementation security controls are `ACCEPTED ON DISPOSABLE LOCAL STACK`, with RPT-06, RPT-10 and RPT-11 recorded as `PARTIALLY VERIFIED` requirement qualifications. Overall release security acceptance is `BLOCKED` by inherited and external prerequisites. This is not a production-readiness claim.
