# DelFlow Phase 2 implementation plan

**Plan date:** 2026-11-27 (Asia/Karachi)  
**Source of truth:** `C:\Users\Hameed ullah\Downloads\DelFlowSSD.docx.pdf`, SHA-256 `976c270a7d6f5308d1e770980f6bb18be0195b208400d5fabe417a7c36b04c7e`. A locally decoded text copy is retained as evidence at `docs/evidence/PHASE-2-SRS-EXTRACT.txt` (43 pages).  
**Scope:** Phase 2 only — Projects, Project Members, Tasks, Task Status/Priority, Task Comments, Task Attachments.

## 1. Mandatory initial inspection record

### 1.1 Repository state observed

- Workspace root: `E:\DelFlow`. It is **not** a Git repository (`git rev-parse` exits 128); no commit, branch, or Conventional Commit history operation is possible. No commit will be created.
- Workspace contains the Phase 0 foundation, Phase 1 implementation, pnpm workspace, Dockerfiles, infrastructure-only Compose file, CI/CD workflows, docs, and evidence logs.
- Working tree was preserved. Existing user files were not deleted or overwritten. The only pre-code change during inspection is the evidence text extraction noted above.
- No `.env` file exists. `.env.example` contains templates only.
- Docker CLI and Compose are not installed; Compose definitions can only be statically verified.
- Existing listeners: PostgreSQL on port `5432` was occupied by an existing process. It was **not** inspected, connected to, modified, or used. Phase 2 verification must use isolated ports/databases.
- Phase 1 independent audit verdict is **NOT ACCEPTED — BLOCKED** (`docs/PHASE-1-INDEPENDENT-AUDIT-REPORT.md`). Its documentation FAIL and environmental BLOCKED findings are not hidden or reclassified. Phase 2 does not retroactively alter that verdict.

### 1.2 Documentation and source review completed

The following were inspected before this plan was written:

- Original SRS/TDD PDF: project overview, functional requirements §2.5–2.10, database design §4.7–4.11, Prisma sketch §5, API design §6, frontend pages §7, BullMQ §13, Redis §14, notification §16, audit §17, phase roadmap §12.
- `docs/SRS-TDD.md`, `docs/ARCHITECTURE.md`, Phase 1 plan, security doc, API contract, development guide, ADRs, acceptance report, and both Phase 1 independent audit reports.
- Prisma schema, both applied migration SQL files, seed, bootstrap-admin script.
- Auth/JWT/RBAC guards, permission catalog/seed, users/roles services, structured audit service, correlation context, Redis services, queue registry, worker, email service/adapters/templates.
- Next.js App Router routes, BFF session/cookie/CSRF layer, API client, hooks, services, Zod schemas, Shadcn-style UI primitives, layout, and existing Jest/Playwright tests.
- Phase 1 isolated E2E harness and prior verification evidence logs.

### 1.3 Prerequisites that cannot be assumed operational

| Capability                   | Inspection result                                                                | Verification approach                                                                                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Running PostgreSQL/Redis     | No isolated listener guaranteed; port `5432` is occupied by an unrelated process | Start isolated PostgreSQL/Redis on non-production ports and a dedicated test database, or mark dependent checks `BLOCKED`.                                |
| Docker/Compose runtime       | CLI unavailable                                                                  | Static YAML validation only; runtime verification remains `BLOCKED`.                                                                                      |
| SMTP delivery                | No credentials/host configured                                                   | Use the existing safe development inbox for queue/consumer verification; real SMTP remains `BLOCKED`.                                                     |
| S3-compatible object storage | No service credentials configured                                                | Implement and unit/integration-test the adapter contract; use local disk storage for live E2E. Real S3 remains `BLOCKED` unless credentials are supplied. |
| Git history                  | Not a repository                                                                 | No commit or history verification.                                                                                                                        |
| Phase 1 acceptance           | Independent audit says NOT ACCEPTED — BLOCKED                                    | Recorded as inherited context; Phase 2 acceptance is judged only on Phase 2 evidence.                                                                     |

## 2. Strict Phase 2 scope

### Implemented

1. `ProjectsModule` — project CRUD, soft delete, archive, membership management, project-scoped policy.
2. `TasksModule` — task CRUD, status/priority endpoints, filters/sorting/pagination, `completed_at` lifecycle.
3. `CommentsModule` — task discussion, safe Markdown subset, @mention parsing, soft delete, ownership/time-window rules.
4. `AttachmentsModule` — multipart upload, storage abstraction, metadata, authorization, signed/secure download, deletion and cleanup jobs.
5. Phase 2 frontend routes, services, schemas, hooks, components, and BFF proxy handlers.
6. Forward-only migration adding only the five Phase 2 tables and four Phase 2 enums.
7. Phase 2 Swagger DTOs/metadata, generated OpenAPI document, unit/integration/security/Playwright tests.

### Explicitly out of scope

Notifications inbox, activity feed, dashboard metrics, global search, reports/exports, settings, Phase 3–5 features, stretch goals, and any placeholder/fake UI for those areas. Existing BullMQ/email and structured audit infrastructure may be reused because Phase 2 requires it.

## 3. Existing architecture reused without rewrite

- NestJS modular monolith, `/api/v1` prefix, global guard order `RateLimitGuard → JwtAuthGuard → PermissionsGuard`.
- `@Public()` bypasses auth/RBAC but not explicit rate limits.
- `JwtAuthGuard` resolves current user, global roles, and effective permissions from Phase 1 tables.
- PrismaService as the only database client; snake_case tables, UUID keys, soft-delete conventions.
- Redis cache DB and BullMQ queue DB separation; typed queue registry with five attempts and exponential 2000 ms backoff.
- Existing email queue, SMTP adapter, safe development inbox adapter, and professional templates.
- Existing structured JSON logger and correlation context. Phase 2 adds safe domain audit events; it does **not** add the Phase 3 Activity Logs module or `audit_logs` read endpoints.
- Next.js BFF HttpOnly cookies, readable CSRF cookie, `x-csrf-token` double submit, single-flight refresh, stale-rotation detection, and server-authoritative authorization.
- Existing design system primitives, TanStack Query, React Hook Form, Zod, Zustand only for UI state.

## 4. Backend design

### 4.1 Module boundaries

| Module               | Responsibility                                                                    | Cross-module communication                                                                                             |
| -------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `ProjectsModule`     | Projects, membership, project policy, project-level role matrix                   | Exports `ProjectAccessService`; other modules inject it, never import its Prisma queries.                              |
| `TasksModule`        | Task lifecycle, filters, audit events, assignee validation                        | Injects `ProjectAccessService` and `Phase2AuditService`; emits notification jobs through injected email queue service. |
| `CommentsModule`     | Comment CRUD, sanitization, mention parsing                                       | Injects `ProjectAccessService`, `Phase2AuditService`, and email queue service.                                         |
| `AttachmentsModule`  | Upload validation, storage adapter, metadata, download tokens, cleanup            | Injects `ProjectAccessService`, `Phase2AuditService`, storage service, and queue registry.                             |
| `StorageModule`      | Local disk and S3-compatible adapters, generated keys, signed URLs, safe deletion | Infrastructure module; no business rules.                                                                              |
| `Phase2AuditService` | Safe structured audit records with actor, request ID, entity, old/new values      | Uses existing logger/correlation services.                                                                             |

`ProjectPolicyService` is a pure rule/matrix service. `ProjectAccessService` performs membership/project lookups through Prisma and applies the policy. Controllers remain thin; all business rules live in services/policies.

### 4.2 Project-level permission matrix

Global RBAC remains distinct from project roles. Global permissions gate coarse capabilities; project roles gate the specific resource.

| Action                                  | owner                         | manager | contributor  | viewer | Global gate                           |
| --------------------------------------- | ----------------------------- | ------- | ------------ | ------ | ------------------------------------- |
| View project/tasks/comments/attachments | yes                           | yes     | yes          | yes    | authenticated + membership            |
| Create task/comment/attachment          | yes                           | yes     | yes          | no     | `tasks:create` / relevant permission  |
| Edit project                            | yes                           | yes     | no           | no     | `projects:update`                     |
| Archive project                         | yes                           | yes     | no           | no     | `projects:update`                     |
| Delete project                          | yes                           | yes     | no           | no     | `projects:delete`                     |
| Add contributor/viewer                  | yes                           | yes     | no           | no     | `projects:update`                     |
| Add manager/owner                       | yes                           | no      | no           | no     | `projects:update`                     |
| Change any member role                  | yes                           | no      | no           | no     | `projects:update`                     |
| Remove ordinary member                  | yes                           | yes     | no           | no     | `projects:update`                     |
| Remove owner                            | only if another owner remains | no      | no           | no     | `projects:update`                     |
| Change task status/priority             | yes                           | yes     | yes          | no     | `tasks:update`                        |
| Delete task                             | yes                           | yes     | creator only | no     | `tasks:delete`                        |
| Edit/delete own comment                 | yes                           | yes     | yes          | no     | `comments:update` / `comments:delete` |
| Delete any comment                      | yes                           | yes     | no           | no     | `comments:delete`                     |
| Delete own attachment                   | yes                           | yes     | yes          | no     | `attachments:delete`                  |
| Delete any attachment                   | yes                           | yes     | no           | no     | `attachments:delete`                  |
| Write to archived project               | yes                           | no      | no           | no     | relevant global gate                  |

The master prompt permits owners/managers to delete projects; the SRS route table names only owners. The implementation follows the explicit master prompt and documents this as a deliberate requirement resolution. A project must never lose its last owner, including via role change, removal, or cascading deactivation of the only owner (deactivation does not remove membership, but assignment/access validation rejects inactive users).

### 4.3 Database changes

A single new forward-only migration `backend/prisma/migrations/20261128000000_add_phase2_core/migration.sql` will add:

- Enums: `project_status`, `project_role`, `task_status`, `task_priority`.
- Tables: `projects`, `project_members`, `tasks`, `task_comments`, `task_attachments`.
- Fields exactly as specified in the master prompt and SRS §4.7–4.11, including nullable `organization_id` reserved for multi-tenancy, `deleted_at` on projects/tasks/comments/attachments, and BigInt `size_bytes`.
- Indexes: project owner/status/active-record, unique `(project_id, user_id)`, membership user lookup, task project/assignee/status/due-date, composite `(project_id, status)`, comment task lookup, attachment task lookup.
- Foreign keys with explicit `onDelete` behavior: dependent Phase 2 records cascade where the parent is hard-deleted; application soft-delete is performed transactionally. No destructive DDL against existing Phase 0/Phase 1 tables.

No existing migration is edited. No database reset, drop, truncate, or seed of production data is performed.

### 4.4 API inventory

All paths are under `/api/v1` and carry Swagger summaries, tags, DTO schemas, success/error responses, auth requirements, and operation descriptions.

| Method | Path                            | Global permission      | Project rule                                       |
| ------ | ------------------------------- | ---------------------- | -------------------------------------------------- |
| GET    | `/projects`                     | authenticated          | membership                                         |
| GET    | `/projects/:id`                 | authenticated          | member                                             |
| POST   | `/projects`                     | `projects:create`      | creator becomes owner                              |
| PATCH  | `/projects/:id`                 | `projects:update`      | owner/manager; archived writable by owner only     |
| DELETE | `/projects/:id`                 | `projects:delete`      | owner/manager; soft delete + cascade               |
| POST   | `/projects/:id/members`         | `projects:update`      | owner/manager; owner role owner-only               |
| DELETE | `/projects/:id/members/:userId` | `projects:update`      | owner/manager; last-owner protected                |
| PATCH  | `/projects/:id/members/:userId` | `projects:update`      | owner only; last-owner protected                   |
| GET    | `/projects/:projectId/tasks`    | authenticated          | member                                             |
| GET    | `/tasks/:id`                    | authenticated          | member                                             |
| POST   | `/projects/:projectId/tasks`    | `tasks:create`         | member; archived restriction                       |
| PATCH  | `/tasks/:id`                    | `tasks:update`         | member; archived restriction; delete rule separate |
| PATCH  | `/tasks/:id/status`             | `tasks:update`         | member; archived restriction                       |
| PATCH  | `/tasks/:id/priority`           | `tasks:update`         | member; archived restriction                       |
| DELETE | `/tasks/:id`                    | `tasks:delete`         | owner/manager or creator; archived restriction     |
| GET    | `/tasks/:taskId/comments`       | authenticated          | member                                             |
| POST   | `/tasks/:taskId/comments`       | `comments:create`      | member; archived restriction                       |
| PATCH  | `/comments/:id`                 | `comments:update`      | author, 15 minutes                                 |
| DELETE | `/comments/:id`                 | `comments:delete`      | author within 15 minutes, or owner/manager         |
| POST   | `/tasks/:taskId/attachments`    | `attachments:create`   | member; multipart, multiple files                  |
| GET    | `/tasks/:taskId/attachments`    | authenticated          | member                                             |
| GET    | `/attachments/:id/download`     | authenticated          | member; returns short-lived signed URL/token       |
| GET    | `/attachments/:id/content`      | token or authenticated | local secure download transport                    |
| DELETE | `/attachments/:id`              | `attachments:delete`   | uploader or owner/manager                          |

Query DTOs use strict whitelisting and a fixed sort allow-list. No raw SQL is assembled from user input. Prisma parameterized queries and typed enums are used throughout.

### 4.5 Task behavior

- Title 1–255 chars; description optional; status/priority enum defaults `todo`/`medium`.
- Assignee must be an active project member; `assigneeId: null` clears assignment.
- `dueDate` on create must be a valid ISO date not earlier than today (UTC); updates use the same validation when supplied.
- Status `done` stamps `completedAt`; moving out of `done` clears it.
- Every actual field change writes one structured audit event with actor, request ID, entity, and old/new values. No-op updates write no audit event.
- Status/assignee changes enqueue email notification jobs through the existing BullMQ email queue. In-app notification inbox remains Phase 3 and is not created.

### 4.6 Comment behavior

- Content 1–5000 chars after trimming. Raw HTML is escaped; permitted Markdown subset is bold, italic, inline code, and safe links. Link schemes are restricted to `http`/`https`.
- Soft delete preserves thread integrity; deleted comments are omitted from listing by default.
- Author edit/delete window is 15 minutes from `createdAt`; owners/managers may delete regardless of age.
- Every read/edit/delete resolves the comment's task → project and checks membership, preventing guessed-ID access.
- @mentions use canonical `@[Display Name](userId)` tokens. Parser validates every referenced user is an active member of the comment's project. Unique valid mentions are enqueued as BullMQ email jobs with correlation headers; invalid mentions are ignored and cannot notify non-members.

### 4.7 Attachment behavior and storage

- Multipart upload accepts field `files` with up to 10 files per request; each file ≤ 25 MB. Multer limits are backed by an explicit service-size check.
- Server-side MIME detection uses magic bytes/content structure, never browser MIME or extension trust:
  - images: PNG, JPEG, GIF, WebP;
  - PDF: `%PDF-`;
  - documents: OLE Office signatures and OOXML ZIP markers (`word/document.xml`, `xl/workbook.xml`, `ppt/presentation.xml`);
  - archives: ZIP local-file header.
- Display filename is sanitized (basename only, control characters removed, ≤ 255 chars). Storage keys are random UUID plus safe extension; traversal segments are rejected.
- Binary data never enters PostgreSQL. The database stores metadata and `file_key` only.
- `StorageService` supports:
  - `local` driver for development, writing under `STORAGE_LOCAL_PATH`;
  - `s3` driver using SigV4 over HTTPS for S3-compatible endpoints, with no new runtime dependency;
  - generated short-lived signed URLs. Local driver uses an HMAC-signed one-time/expiring token served by the authorized `/attachments/:id/content` endpoint.
- Upload partial failure: if object write succeeds and database persistence fails, the service attempts object deletion and logs the cleanup result.
- Delete: soft-delete DB row and enqueue an idempotent `attachment-cleanup` job on the scheduler queue with a 24-hour delay. The worker processor removes the object; deleting an already-missing object is a successful no-op.
- No permanent public object URL, storage secret, private key, or token is returned to browser code.

### 4.8 Audit and notification integration

- `Phase2AuditService` extends the existing safe structured logging pattern with allow-listed fields: `actorId`, `requestId`, `entityId`, `entityType`, `module`, `action`, `oldData`, `newData`, `reason`. Values are length-bounded; no binary, token, password, or storage secret is logged.
- `EmailQueueService` gains `enqueueTaskNotification` and `enqueueMention` using the existing email queue, five attempts, exponential 2000 ms backoff, and correlation headers.
- `EmailService` dispatches job types `password-reset`, `task-notification`, `comment-mention`, with safe templates and development-inbox compatibility.
- Worker registers corresponding processors and failed-job logging. Real SMTP delivery remains unavailable; development inbox verifies queue-to-consumer behavior.

## 5. Frontend design

### Routes

- `/projects` — project list, search/filter, empty/loading/error states, create dialog.
- `/projects/[id]` — project detail, members panel, Kanban board, task filters/sorting/pagination, create/edit task dialogs, status drag/drop and select fallback, priority changes, delete confirmation, archive/delete project actions, access-denied state.
- `/projects/[id]/tasks/[taskId]` — task detail, status/priority/assignee/due date controls, comments thread with @mention picker and sanitized rendering, attachments list/upload/download/delete.
- BFF handlers under `/api/projects/[[...path]]`, `/api/tasks/[[...path]]`, `/api/comments/[[...path]]`, `/api/attachments/[[...path]]` preserve HttpOnly cookies, CSRF double submit, single-flight refresh, and raw multipart forwarding.

### Implementation rules

- New services are the only HTTP call sites; components call hooks. Zod schemas validate API responses and forms.
- All actions are server-enforced; UI hides unavailable controls only as a convenience.
- Responsive desktop/tablet/mobile layouts, keyboard-accessible controls, labels, focus states, `aria-live` status regions, skeleton/empty/error/success states, confirmation dialogs, toasts, upload progress, and retry actions.
- No hardcoded sample data, fake buttons, direct DB access, or token/secret exposure.

## 6. Testing strategy

| Layer         | Scope                                                                                                                                                                                                                                                                              | Target                                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Backend unit  | Projects, membership policy/access, tasks, comments, attachments, storage, audit, email job payloads, DTO validation                                                                                                                                                               | All business rules and negative branches; ≥80% for every new `*.service.ts` and policy service, reported per metric |
| Frontend unit | Services/schemas/hooks/components for projects, tasks, comments, attachments                                                                                                                                                                                                       | Loading/empty/error states, access-denied UI, form validation, sanitized rendering                                  |
| Integration   | Isolated PostgreSQL: migration deploy, constraints, transactions, soft-delete cascade, last-owner protection, duplicate membership, `completed_at`, comment window                                                                                                                 | `backend/test/e2e/phase2-integration.spec.ts`                                                                       |
| Security      | BOLA/IDOR, cross-project access, role escalation, global RBAC, archived bypass, assignment validation, comment ownership/time window, XSS/Markdown, MIME spoofing, oversized upload, traversal, unauthorized download, storage key disclosure, mass assignment, unsafe sort/filter | `backend/test/e2e/phase2-security.spec.ts`                                                                          |
| Playwright    | 12 required workflows listed in the master prompt                                                                                                                                                                                                                                  | `e2e/phase-2.spec.ts`                                                                                               |
| Storage       | Local adapter live; S3 adapter contract via unit/mocked HTTP; cleanup job idempotency                                                                                                                                                                                              | Real S3 marked `BLOCKED` without credentials                                                                        |
| Quality       | `format:check`, `lint`, `typecheck`, `test`, `test:coverage`, backend E2E, builds, OpenAPI generation + structural check                                                                                                                                                           | Full final re-run after all defect fixes                                                                            |

No test is reported as passed unless it was executed in this workspace. Infrastructure-dependent tests that cannot be safely started are marked `BLOCKED` with the exact reason.

## 7. Documentation deliverables

- This plan and `docs/PHASE-2-REQUIREMENTS-TRACEABILITY.md` (created before implementation).
- Updated `docs/PHASE-2-REQUIREMENTS-TRACEABILITY.md` with final evidence/verdicts.
- `docs/PHASE-2-SECURITY-REVIEW.md` with the attack matrix and findings.
- `docs/PHASE-2-ACCEPTANCE-REPORT.md` with verdicts limited to `ACCEPTED`, `NOT ACCEPTED`, `BLOCKED`.
- Generated `docs/api/phase-2-openapi.json`; Phase 1 contract retained.
- Evidence logs under `docs/evidence/` for every final verification command.

## 8. Acceptance criteria

Phase 2 may be labelled `ACCEPTED` only when all critical functional, authorization, data-integrity, upload-security, storage-cleanup, integration, and required browser workflows pass with fresh evidence; coverage for new services reaches at least 80% on all four metrics; OpenAPI covers every endpoint; and no in-scope defect remains open. Environmental gaps (Docker runtime, real SMTP, real S3 credentials, Git history) are reported as `BLOCKED` and do not become fake PASS results. Phase 3 remains untouched and requires explicit approval.
