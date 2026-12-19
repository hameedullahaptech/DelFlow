# DelFlow Phase 2 requirements traceability

**Created before implementation:** 2026-11-27  
**Final verification:** 2026-11-28  
**Source of truth:** original `DelFlowSSD.docx.pdf` (SHA-256 `976c270a7d6f5308d1e770980f6bb18be0195b208400d5fabe417a7c36b04c7e`; decoded evidence `docs/evidence/PHASE-2-SRS-EXTRACT.txt`) and the Phase 2 master implementation prompt.  
**Planning record:** [PHASE-2-IMPLEMENTATION-PLAN.md](PHASE-2-IMPLEMENTATION-PLAN.md).  
**Verdict values:** only `ACCEPTED`, `NOT ACCEPTED`, or `BLOCKED`.

## Evidence legend

| Code     | Artifact                                                                                                                                                                    |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UNIT`   | `docs/evidence/PHASE-2-UNIT-ALL.log` and `docs/evidence/PHASE-2-BACKEND-UNIT.log`                                                                                           |
| `COV`    | `docs/evidence/PHASE-2-COVERAGE.log`                                                                                                                                        |
| `INT`    | `docs/evidence/PHASE-2-BACKEND-E2E-INTEGRATION.log`                                                                                                                         |
| `SEC`    | `docs/evidence/PHASE-2-BACKEND-E2E-SECURITY.log`                                                                                                                            |
| `PW`     | `docs/evidence/PHASE-2-PLAYWRIGHT.log`                                                                                                                                      |
| `API`    | `docs/api/phase-2-openapi.json`, `docs/evidence/PHASE-2-OPENAPI-GENERATE.log`, `docs/evidence/PHASE-2-OPENAPI-STRUCTURE.log`                                                |
| `DB`     | `docs/evidence/PHASE-2-DATABASE.log`                                                                                                                                        |
| `ENV`    | `docs/evidence/PHASE-2-ENVIRONMENT.log`                                                                                                                                     |
| `STATIC` | `docs/evidence/PHASE-2-FORMAT-CHECK.log`, `docs/evidence/PHASE-2-LINT.log`, `docs/evidence/PHASE-2-TYPECHECK.log`, `docs/evidence/PHASE-2-BUILD.log`                        |
| `SRC`    | `backend/src/modules/{projects,tasks,comments,attachments}`, `backend/src/common`, `frontend/src`, `backend/prisma/migrations/20261128000000_add_phase2_core/migration.sql` |

`ACCEPTED` means the requirement was verified on the disposable local test stack with saved evidence. `BLOCKED` means implementation exists but required infrastructure or an inherited prerequisite could not be verified in this environment. `NOT ACCEPTED` is used only for a verified failure; no verified, unfixed Phase 2 failure remains.

## 1. Inherited state and prerequisites

| Ref    | Requirement / constraint                                       | Final evidence                                                                                                                                                                                                                                                                             | Verdict    |
| ------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| INH-01 | Preserve Phase 0 and Phase 1 work and uncommitted user changes | `ENV`; no destructive operation against the workspace or an existing database; additive migration only (`DB`)                                                                                                                                                                              | `ACCEPTED` |
| INH-02 | Do not hide Phase 1 audit verdict                              | `docs/PHASE-1-INDEPENDENT-AUDIT-REPORT.md` remains the historical `NOT ACCEPTED — BLOCKED` audit record; the 2026-11-28 remediation superseded only the implementation verdict with `PARTIALLY ACCEPTED`, while the release verdict remains `BLOCKED`; stated in all three Phase 2 reports | `ACCEPTED` |
| INH-03 | Do not assume services are running                             | `ENV`; dedicated PostgreSQL `55434`, Redis `55891`, API `4000`, frontend `3000` were started for verification                                                                                                                                                                              | `ACCEPTED` |
| INH-04 | Docker runtime verification                                    | `ENV`: Docker and docker-compose CLI unavailable; Compose/local volume runtime was not exercised                                                                                                                                                                                           | `BLOCKED`  |
| INH-05 | Real SMTP delivery                                             | `ENV`: SMTP host/user/password absent; development inbox and BullMQ producer verified in `INT`                                                                                                                                                                                             | `BLOCKED`  |
| INH-06 | Real S3-compatible storage                                     | `ENV`: endpoint/bucket/keys absent; local driver verified live, S3 SigV4 adapter contract unit-tested                                                                                                                                                                                      | `BLOCKED`  |
| INH-07 | Git commit / Conventional Commit history                       | `ENV`: git CLI present but `E:\DelFlow` is not a Git repository; no commit was created                                                                                                                                                                                                     | `BLOCKED`  |

## 2. SRS / master prompt requirement map

### 2.1 Projects

| Ref    | Requirement                                                                       | Implementation / evidence                                                                                             | Verdict    |
| ------ | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------- |
| PRJ-01 | Project fields and UUID/status/timestamps/soft delete                             | `SRC`: `Project` Prisma model and additive migration; `DB`: schema valid, migration deployed; `INT`: schema assertion | `ACCEPTED` |
| PRJ-02 | Creator automatically becomes owner                                               | `SRC`: `ProjectsService.create` transactional owner membership; `INT`, `PW` workflow 3                                | `ACCEPTED` |
| PRJ-03 | Multiple owners                                                                   | `SRC`: ownership is a membership row, not a single immutable scalar; `INT` owner-count tests                          | `ACCEPTED` |
| PRJ-04 | Archived projects read-only except owners                                         | `SRC`: `ProjectPolicyService.assertWritable` and `ProjectAccessService.assertWritable`; `SEC`, `UNIT` regression      | `ACCEPTED` |
| PRJ-05 | Owners/managers delete project; soft delete cascades to tasks and related records | `SRC`: transactional `ProjectsService.softDelete`; documented prompt/SRS conflict; `INT`, `PW` workflow 16            | `ACCEPTED` |
| PRJ-06 | Project list limited to authenticated user's memberships                          | `SRC`: membership-scoped Prisma query; `INT` cross-project test, `SEC` BOLA test                                      | `ACCEPTED` |
| PRJ-07 | Pagination/filtering/sorting                                                      | `SRC`: fixed allow-list DTO maps; `API` query documentation; `SEC` unsafe-query test, `PW` workflow 8                 | `ACCEPTED` |

### 2.2 Project members and project RBAC

| Ref    | Requirement                                                      | Implementation / evidence                                                                                             | Verdict    |
| ------ | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------- |
| MEM-01 | Roles owner/manager/contributor/viewer distinct from global RBAC | `SRC`: `ProjectRole` enum and `ProjectPolicyService`; `UNIT` role matrix, `SEC` global/project separation test        | `ACCEPTED` |
| MEM-02 | Always retain at least one owner                                 | `SRC`: transactional owner-count guards; `INT`, `UNIT`, `SEC`                                                         | `ACCEPTED` |
| MEM-03 | Only owners change member roles                                  | `SRC`: `assertCanChangeMemberRole`; `SEC` every-role negative test                                                    | `ACCEPTED` |
| MEM-04 | Owners/managers add/remove members; owner role owner-only        | `SRC`: role-aware membership service and policy; `SEC`, `PW` workflows 5–6                                            | `ACCEPTED` |
| MEM-05 | Prevent duplicate membership                                     | `SRC`: unique `(project_id, user_id)` index and pre-check; `INT` duplicate test                                       | `ACCEPTED` |
| MEM-06 | Added users must exist and be active                             | `SRC`: active-user validation before insert; `SEC` inactive-member test                                               | `ACCEPTED` |
| MEM-07 | Membership check on every resource access                        | `SRC`: shared `ProjectAccessService`; `SEC` BOLA/IDOR and guessed-resource tests                                      | `ACCEPTED` |
| MEM-08 | Centralized policy, documented matrix                            | `SRC`: `ProjectPolicyService`; role matrix in [PHASE-2-SECURITY-REVIEW.md](PHASE-2-SECURITY-REVIEW.md); `UNIT`, `SEC` | `ACCEPTED` |

### 2.3 Tasks

| Ref    | Requirement                                                                | Implementation / evidence                                                                                              | Verdict    |
| ------ | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------- |
| TSK-01 | Task fields and enums                                                      | `SRC`: `Task` Prisma model, `task_status`, `task_priority`; `DB`, `INT`                                                | `ACCEPTED` |
| TSK-02 | Task belongs to exactly one project                                        | `SRC`: required `projectId` foreign key; `DB`, `INT`                                                                   | `ACCEPTED` |
| TSK-03 | Assignee must be active project member                                     | `SRC`: `ProjectAccessService.assertAssignee`; `SEC` cross-project/inactive assignee tests                              | `ACCEPTED` |
| TSK-04 | Due date ISO and not before today on create                                | `SRC`: DTO transform and service validation; `UNIT` frontend/backend date tests                                        | `ACCEPTED` |
| TSK-05 | Unrestricted status transitions; `completed_at` stamp/clear                | `SRC`: `TasksService` status logic; `INT`, `PW` workflows 7, 9, 10, 15                                                 | `ACCEPTED` |
| TSK-06 | Filters/sorting/pagination incl. assignee/priority/status/due date         | `SRC`: allow-list query DTO; `API` documented filters; `SEC` unsafe-query test, `PW` workflow 8                        | `ACCEPTED` |
| TSK-07 | Audit every actual field change with actor/request/entity/old-new          | `SRC`: `Phase2AuditService` calls in task create/update/delete with structured actor/correlation/old-new data; `UNIT`  | `ACCEPTED` |
| TSK-08 | Status/assignee changes enqueue notification via existing BullMQ; no inbox | `SRC`: `EmailQueueService.enqueueTaskNotification`; `INT` queue assertion; no notifications-inbox endpoint or UI added | `ACCEPTED` |

### 2.4 Comments

| Ref    | Requirement                                                       | Implementation / evidence                                                                                         | Verdict    |
| ------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------- |
| CMT-01 | Content 1–5000 chars, HTML stripped, basic Markdown preserved     | `SRC`: DTO limits and `CommentSanitizerService`; `SEC` XSS/Markdown test, `UNIT` sanitizer tests                  | `ACCEPTED` |
| CMT-02 | Soft-deleted comments                                             | `SRC`: `deletedAt` field and filtered reads; `INT`, `PW` workflow 11                                              | `ACCEPTED` |
| CMT-03 | Author edit/delete within 15 minutes                              | `SRC`: injected clock and `COMMENT_EDIT_WINDOW_MS`; `INT` boundary test, `SEC` bypass test                        | `ACCEPTED` |
| CMT-04 | Owner/manager delete according to SRS                             | `SRC`: `assertCanDeleteComment`; `SEC` role matrix                                                                | `ACCEPTED` |
| CMT-05 | Membership enforced on list/create/read/edit/delete               | `SRC`: shared access resolution; `SEC` guessed-comment-ID test                                                    | `ACCEPTED` |
| CMT-06 | @mentions against real project members; queued, never non-members | `SRC`: canonical mention parser, active-member validation, BullMQ email job; `SEC` mention test, `PW` workflow 11 | `ACCEPTED` |

### 2.5 Attachments

| Ref    | Requirement                                               | Implementation / evidence                                                                                               | Verdict    |
| ------ | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------- |
| ATT-01 | 25 MB max, allowed categories                             | `SRC`: multer limit plus `AttachmentMimeService` size check; `SEC` oversize test                                        | `ACCEPTED` |
| ATT-02 | Server-side MIME allow-list; no extension/browser trust   | `SRC`: magic-byte/structure sniffing; `SEC` spoofed MIME test                                                           | `ACCEPTED` |
| ATT-03 | Generated non-guessable keys, traversal-safe filenames    | `SRC`: UUID keys and `sanitizeFileName`; `SEC` traversal test                                                           | `ACCEPTED` |
| ATT-04 | Metadata only in PostgreSQL                               | `SRC`: `file_key` metadata column only; `DB` schema; `INT` metadata-only assertion                                      | `ACCEPTED` |
| ATT-05 | S3-compatible plus local Docker volume dev storage        | Local driver verified live in `INT`/`PW`; S3 SigV4 contract unit-tested; Docker runtime and real S3 unavailable (`ENV`) | `BLOCKED`  |
| ATT-06 | No permanent public URLs; authorized short-lived download | `SRC`: HMAC token bound to attachment/user/expiry, S3 presigned GET; `SEC` membership, binding and expiry tests         | `ACCEPTED` |
| ATT-07 | Uploader or owner/manager delete; soft-delete record      | `SRC`: `assertCanDeleteAttachment` and `deletedAt`; `SEC` role matrix, `PW` workflow 12                                 | `ACCEPTED` |
| ATT-08 | Scheduled object cleanup, idempotent retries              | `SRC`: cleanup queue/processor and worker registrar; `INT` cleanup-queue assertion, `COV` storage/attachments tests     | `ACCEPTED` |
| ATT-09 | Partial failure cleans orphaned object                    | `SRC`: compensating `cleanupStoredKeys`; `UNIT` storage/upload failure tests                                            | `ACCEPTED` |

### 2.6 Database and migrations

| Ref   | Requirement                                                | Implementation / evidence                                                                                        | Verdict    |
| ----- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------- |
| DB-01 | Five tables and four enums                                 | `INT` asserts exactly `projects`, `project_members`, `tasks`, `task_comments`, `task_attachments` and four enums | `ACCEPTED` |
| DB-02 | Preserve Phase 1 tables/relationships                      | `SRC`: additive migration only; `INT` confirms Phase 1 tables remain; `DB`                                       | `ACCEPTED` |
| DB-03 | Required indexes/constraints                               | `SRC`: Prisma `@@index`, `@@unique`, FK actions; `DB`: `prisma validate` and migrate status                      | `ACCEPTED` |
| DB-04 | Never reset/drop/truncate existing DB; isolated tests only | `ENV`: disposable DB/ports; `DB`: no pending destructive operation; seed script limited to test database         | `ACCEPTED` |

### 2.7 Frontend

| Ref   | Requirement                                                                                                    | Implementation / evidence                                                                         | Verdict    |
| ----- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------- |
| UI-01 | Projects list/empty/loading/error/create/detail/edit/archive/delete                                            | `SRC`: `frontend/src/app/projects/**`; `PW` workflows 2–4, 16                                     | `ACCEPTED` |
| UI-02 | Member list/add/remove/change role/access denied                                                               | `SRC`: project detail members panel; `PW` workflows 5–6, 13–14                                    | `ACCEPTED` |
| UI-03 | Task list/Kanban/create/edit/detail/status drag-drop/priority/assignee/due date/filters/sort/pagination/delete | `SRC`: task board/detail; `PW` workflows 7–10, 15                                                 | `ACCEPTED` |
| UI-04 | Comment panel/add/edit/delete/@mention/sanitized rendering/states                                              | `SRC`: task detail discussion panel; `PW` workflow 11; `SEC` sanitizer test                       | `ACCEPTED` |
| UI-05 | Attachment upload/progress/validation/list/download/delete/error/retry                                         | `SRC`: task detail attachments panel and BFF binary proxy; `PW` workflow 12; `SEC` download test  | `ACCEPTED` |
| UI-06 | Responsive, accessible, no fake actions/sample data/direct DB/token exposure                                   | `SRC`: design-system components, BFF cookies, client Zod validation; `PW` across all 16 workflows | `ACCEPTED` |

### 2.8 Security review and tests

| Ref     | Requirement                                                           | Implementation / evidence                                                                   | Verdict    |
| ------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------- |
| SEC-01  | BOLA/IDOR, cross-project, global RBAC bypass, role escalation         | `SEC` tests 1, 3; `SRC`: shared access service + `PermissionsGuard` + policy                | `ACCEPTED` |
| SEC-02  | Last owner, archived write, assignment, comment ownership/time bypass | `SEC` tests 2, 4, 5; `UNIT` archived contributor-task deletion regression                   | `ACCEPTED` |
| SEC-03  | XSS, unsafe Markdown, filename XSS, MIME spoofing, traversal          | `SEC` tests 7, 8; `UNIT` sanitizer/storage tests                                            | `ACCEPTED` |
| SEC-04  | Oversized upload, unauthorized download, storage key disclosure       | `SEC` tests 8, 9; `SRC`: limits, HMAC token, opaque responses                               | `ACCEPTED` |
| SEC-05  | Rate limiting/request abuse, mass assignment, unsafe query            | `SEC` test 6; `SRC`: global limiter, DTO whitelists, fixed sort maps, CSRF BFF writes       | `ACCEPTED` |
| TEST-01 | Unit/integration/security meaningful tests                            | `UNIT`: 270 backend + 45 frontend tests; `INT`: 8; `SEC`: 9                                 | `ACCEPTED` |
| TEST-02 | Playwright 12 complete workflows                                      | `PW`: 16/16 workflows passed on production build against the disposable stack               | `ACCEPTED` |
| TEST-03 | ≥80% coverage for new services, four metrics reported                 | `COV`: all new services ≥80% for statements/branches/functions/lines; minimum branch 80.00% | `ACCEPTED` |

### 2.9 API documentation and quality

| Ref    | Requirement                                                                              | Implementation / evidence                                                                                                       | Verdict    |
| ------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| DOC-01 | Swagger on every new endpoint incl. schemas/rules/auth/errors/pagination/multipart       | `API`: 99 PASS / 0 FAIL; all Phase 2 refs resolve; inherited Phase 1 dangling refs recorded, not hidden                         | `ACCEPTED` |
| QLT-01 | Modular boundaries, thin controllers, DTOs, typed errors, transactions, correlation logs | `SRC`, `STATIC`, `INT`, `SEC`; structured `Phase2AuditService` records actor, correlation and old/new values                    | `ACCEPTED` |
| QLT-02 | Autonomous defect resolution and full affected re-run                                    | Final archived-task policy defect was fixed, regression added, then unit, coverage, integration, security, build and E2E re-run | `ACCEPTED` |
| ACC-01 | Final acceptance/security/traceability reports                                           | This file, `docs/PHASE-2-ACCEPTANCE-REPORT.md`, `docs/PHASE-2-SECURITY-REVIEW.md`                                               | `ACCEPTED` |
| END-01 | No Phase 3, no commit, no database reset, wait for approval                              | `ENV` confirms no Git repository and no commit; `DB`/`ENV` confirm disposable test DB only; no Phase 3 code added               | `ACCEPTED` |

## 3. Explicit out-of-scope confirmation

The following have no Phase 2 implementation: notifications inbox endpoints/UI, activity feed endpoints/UI, dashboard metrics, global search, reports/exports, settings, Phase 3–5 features, and stretch goals. Existing email queue and structured audit code is reused only as required by Phase 2 workflows.

## 4. Overall decision

| Decision area                                                  | Verdict    |
| -------------------------------------------------------------- | ---------- |
| Phase 2 implementation and disposable local-stack verification | `ACCEPTED` |
| Phase 2 release acceptance after inherited/environment gaps    | `BLOCKED`  |

The release decision is `BLOCKED` because INH-04, INH-05, INH-06 and INH-07 remain unverifiable here. The inherited Phase 1 implementation verdict is now `PARTIALLY ACCEPTED` after authoritative-SRS remediation, while its release verdict remains `BLOCKED`. No Phase 2 row is marked `NOT ACCEPTED`: the confirmed defects were fixed and fully re-verified.

## 5. 2026-11-28 independent remediation update

**Verification date:** 2026-11-28 (UTC). **Source:** original SRS SHA-256 `976c270a7d6f5308d1e770980f6bb18be0195b208400d5fabe417a7c36b04c7e`, decoded in `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt`.

| Ref      | Change                                                                                                                           | Evidence / status                                                                                                                                                                    |
| -------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| FIX-01   | Project description limit corrected from `5000` to SRS §2.5 `2000` in backend DTO and frontend Zod schema; boundary tests added  | `backend/test/phase2-policy-storage.spec.ts`, `frontend/tests/phase2-schemas.test.ts`; `VERIFIED`                                                                                    |
| FIX-02   | Archived-project attachment upload now calls `assertWritable`; manager/contributor upload returns `403`                          | `backend/src/modules/attachments/attachments.service.ts`, `docs/evidence/PHASE-2-REMEDIATION-BACKEND-E2E.log`; `VERIFIED`                                                            |
| FIX-03   | Invalid/cross-project/inactive assignee now returns `422` as required by SRS §6.3 instead of `403`                               | `project-access.service.ts`, backend unit and E2E regression tests; `VERIFIED`                                                                                                       |
| FIX-04   | Stale job-name assertions updated to current `notification` contract (`task_assigned`, `task_status_changed`, `comment_mention`) | `phase2-integration.spec.ts`, `phase2-security.spec.ts`, `PHASE-2-REMEDIATION-BACKEND-E2E.log` 17/17; `VERIFIED`                                                                     |
| FIX-05   | Nine dangling response-schema refs resolved via `ApiExtraModels` in `ApiSuccessResponse`                                         | `docs/evidence/PHASE-1-2-REMEDIATION-OPENAPI-ANALYSIS.log` — `missingRefs: []`; `VERIFIED`                                                                                           |
| TEST-01R | Full regression re-run                                                                                                           | backend `342/342`, frontend `60/60`, affected units `75/75`, frontend schema `3/3`, backend E2E `17/17`, browser `24/24`, coverage `98.48% statements / 92.23% branches`; `VERIFIED` |
| SEC-R    | Security posture re-review                                                                                                       | Authorization/data-protection controls `ACCEPTED`; no DLQ and no `@nestjs/throttler`; dependency advisories unresolved; `PARTIALLY VERIFIED`                                         |
| ENV-R    | Disposable stack verification                                                                                                    | isolated PostgreSQL `delflow_phase2_remediation` and Redis `55892`; migrations up to date; no existing data overwritten; `VERIFIED`                                                  |

**Updated decision:** Phase 2 functional implementation and disposable-stack verification remain `ACCEPTED`. Overall SRS implementation is `PARTIALLY ACCEPTED` because of cross-cutting strict deviations retained in [PHASE-1-2-RELEASE-READINESS.md](PHASE-1-2-RELEASE-READINESS.md). Release remains `BLOCKED`.
