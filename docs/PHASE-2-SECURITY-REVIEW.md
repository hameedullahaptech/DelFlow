# DelFlow Phase 2 security review

**Verification window:** 2026-11-27–2026-11-28  
**Scope:** Projects, Members, Tasks, Status/Priority, Comments and Attachments. No Phase 3 module, notifications inbox, activity feed, dashboard, global search, report/export or settings feature was added.  
**Source of truth:** original `DelFlowSSD.docx.pdf` and `docs/evidence/PHASE-2-SRS-EXTRACT.txt`.  
**Related record:** [PHASE-2-ACCEPTANCE-REPORT.md](PHASE-2-ACCEPTANCE-REPORT.md).

> The Phase 1 independent audit verdict remains the historical **NOT ACCEPTED — BLOCKED** record. The 2026-11-28 authoritative-SRS remediation superseded only its implementation verdict with `PARTIALLY ACCEPTED`; the Phase 1 release verdict remains `BLOCKED`. Phase 2 does not hide or reverse those limits, and the inherited strict deviations are carried into this review as blocked prerequisites.

## 1. Security decision

| Decision area                                                        | Verdict    |
| -------------------------------------------------------------------- | ---------- |
| Phase 2 authorization, input validation and data protection controls | `ACCEPTED` |
| Phase 2 security verification on the disposable local stack          | `ACCEPTED` |
| Overall release security acceptance                                  | `BLOCKED`  |

The `BLOCKED` release verdict is caused by inherited Phase 1 strict SRS deviations, unavailable Docker/Compose runtime, absent TLS/p95 evidence, absent SMTP credentials, absent S3-compatible storage credentials, unresolved dependency advisories and the absence of a Git repository. No verified, unfixed Phase 2 security failure remains.

## 2. Trust boundaries

```text
Browser
  │ cookies (HttpOnly access + refresh), CSRF header on writes
  ▼
Next.js BFF route handlers
  │ bearer access token on internal API calls; raw multipart bytes preserved
  ▼
NestJS API
  │ Global guards: auth, RBAC permission, rate limit, correlation
  │ ProjectPolicyService: per-project role and archived-state decisions
  ▼
PostgreSQL  Redis / BullMQ  Local disk or S3-compatible object storage
```

Authorization is always recomputed from current database state on the backend. Hiding a button in the frontend is only a usability measure, never a security control. The browser never reads a database connection, JWT signing secret, storage key or object-store credential.

## 3. Project authorization matrix

Global RBAC permissions are checked first by `PermissionsGuard`. Project membership and the matrix below are then enforced by `ProjectAccessService` and `ProjectPolicyService`. Project roles are not global roles and do not grant access to API endpoints by themselves.

| Action                                     | Owner       | Manager     | Contributor       | Viewer            | Archived project |
| ------------------------------------------ | ----------- | ----------- | ----------------- | ----------------- | ---------------- |
| Read project, tasks, comments, attachments | Yes         | Yes         | Yes               | Yes               | Yes              |
| Update project                             | Yes         | Yes         | No                | No                | Owner only       |
| Delete project                             | Yes         | Yes         | No                | No                | Owner only       |
| Add contributor/viewer                     | Yes         | Yes         | No                | No                | Owner only       |
| Add manager/owner                          | Yes         | No          | No                | No                | Owner only       |
| Change member role                         | Yes         | No          | No                | No                | Owner only       |
| Remove contributor/viewer                  | Yes         | Yes         | No                | No                | Owner only       |
| Remove manager/owner                       | Yes         | No          | No                | No                | Owner only       |
| Create/update task, comment, attachment    | Yes         | Yes         | Yes               | No                | Owner only       |
| Delete task                                | Any         | Any         | Own task only     | No                | Owner only       |
| Edit comment                               | Author only | Author only | Author only       | No                | Owner only       |
| Delete comment                             | Any         | Any         | Own within 15 min | Own within 15 min | Owner only       |
| Delete attachment                          | Any         | Any         | Own upload only   | No                | Owner only       |

Invariants enforced outside the matrix:

- A project must retain at least one owner on removal, role change and project deletion.
- A target user must be active and not soft-deleted before membership, assignment or mention is accepted.
- Assignees must be active members of the same project.
- An archived project is read-only for everyone except its owners. A late defect where a contributor could delete their own task in an archived project was corrected in `assertCanDeleteTask`, covered by a regression assertion and fully re-verified.
- Project deletion follows the master prompt rather than the conflicting owner-only SRS sentence: managers may delete active projects, owners may also delete archived projects. This is a documented deviation, not an accidental privilege expansion.

Evidence: `backend/src/modules/projects/project-policy.service.ts`, `backend/src/modules/projects/project-access.service.ts`, `docs/evidence/PHASE-2-BACKEND-E2E-SECURITY.log`, `docs/evidence/PHASE-2-COVERAGE.log`.

## 4. Threat and control review

| Threat                                                     | Control                                                                                                                                                             | Verdict    | Evidence                                      |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------------------------------------------- |
| BOLA/IDOR on another project's task, comment or attachment | Every service resolves the resource through the project membership context before returning or mutating it; no client-supplied project ownership is trusted         | `ACCEPTED` | `SEC` test 1; `PW` workflow 14                |
| Cross-project assignee or @mention                         | `assertAssignee` and mention resolution require an active member of the same project                                                                                | `ACCEPTED` | `SEC` tests 4, 7                              |
| Role escalation or global RBAC bypass                      | Central project policy is separate from global permission guards; manager cannot add/change/remove owners; viewer has no create/update mutation path                | `ACCEPTED` | `SEC` tests 3, 6; `UNIT` role matrix          |
| Last owner removed or demoted                              | Transactional owner-count checks on remove, role change and delete                                                                                                  | `ACCEPTED` | `INT`, `SEC` test 2, `UNIT`                   |
| Archived-project mutation                                  | `assertWritable` on every write path; owner-only exception; task-delete creator regression fixed                                                                    | `ACCEPTED` | `SEC` test 5, `UNIT`                          |
| Comment HTML/script injection                              | HTML is escaped first; only a small Markdown subset is rendered; control characters removed; links restricted to `http`/`https` with `noopener noreferrer nofollow` | `ACCEPTED` | `SEC` test 7, `UNIT` sanitizer tests          |
| Comment length and ownership bypass                        | 1–5000 character validation; author-only edit; 15-minute injected-clock window; owner/manager delete exception                                                      | `ACCEPTED` | `INT`, `SEC` test 7                           |
| Fake or non-member mention notification                    | Mention tokens are canonical `@[name](uuid)` values; only active same-project members become valid mentions and queue email jobs                                    | `ACCEPTED` | `SEC` test 7, `INT` queue test                |
| Attachment MIME spoofing                                   | Browser-provided MIME and filename are ignored; magic bytes and ZIP contents determine the server-side allow-list result                                            | `ACCEPTED` | `SEC` test 8, `UNIT` MIME tests               |
| Oversized or multi-file upload abuse                       | 25 MB per-file limit and 10-file request cap enforced before storage; maximum file count documented in OpenAPI                                                      | `ACCEPTED` | `SEC` test 6, `API`, `INT`                    |
| Path traversal and unsafe download filenames               | Client filenames are reduced to a sanitized basename; generated UUID keys are used for storage; keys are pattern-checked and resolved inside the storage root       | `ACCEPTED` | `SEC` test 8, `UNIT` storage tests            |
| Public or permanent attachment URLs                        | Response exposes an opaque, short-lived HMAC token; the token is bound to attachment ID, user ID and expiry; local mode returns no signed public URL                | `ACCEPTED` | `SEC` test 9, `INT` download test             |
| Storage key disclosure or unauthorized download            | `file_key` is not returned by list/detail responses; download requires membership plus token verification; S3 mode uses short-lived presigned GET                   | `ACCEPTED` | `SEC` test 9, `SRC` response DTOs             |
| Binary content in PostgreSQL                               | Schema stores metadata and `file_key` only; bytes go to local disk or object storage                                                                                | `ACCEPTED` | `DB`, `INT` metadata-only assertion           |
| Orphaned objects after partial upload failure              | Compensating deletes remove every successfully stored key on failure; cleanup deletion is idempotent for missing objects                                            | `ACCEPTED` | `UNIT`, `INT` cleanup assertion               |
| Mass assignment and unsafe sort/filter injection           | DTO whitelists and fixed `orderBy` maps; unknown fields and unsafe values are rejected                                                                              | `ACCEPTED` | `SEC` test 6, `API`                           |
| CSRF, token exposure and request abuse                     | Browser talks only to the BFF; writes require CSRF; cookies are HttpOnly/SameSite; access token is attached server-side; existing global rate limiter remains       | `ACCEPTED` | `PW` across 16 workflows, `SEC` test 6, `SRC` |
| Audit trail gaps                                           | `Phase2AuditService` records actor, correlation ID, entity, action and old/new values for Phase 2 mutations                                                         | `ACCEPTED` | `UNIT`, `SRC`, `INT`                          |

`SEC` refers to `docs/evidence/PHASE-2-BACKEND-E2E-SECURITY.log`; `INT` refers to `docs/evidence/PHASE-2-BACKEND-E2E-INTEGRATION.log`; `PW` refers to `docs/evidence/PHASE-2-PLAYWRIGHT.log`; `UNIT` refers to `docs/evidence/PHASE-2-COVERAGE.log`; `API` refers to `docs/evidence/PHASE-2-OPENAPI-STRUCTURE.log`; `DB` refers to `docs/evidence/PHASE-2-DATABASE.log`.

## 5. Secrets, storage and delivery posture

- JWT secrets, download-token secret, Redis connections, database URL and storage credentials are read from environment configuration. No secret is committed to source or sent to the browser.
- Production environment validation requires an explicit download-token secret. A fixed development fallback exists only for local use and is not a production credential.
- Local storage resolves every key under the configured root and rejects keys that escape it. The verified runtime used a disposable test-storage path, not a production bucket.
- S3-compatible signing implements SigV4 presigned GET/PUT/DELETE with RFC3986 path encoding. The adapter contract is unit-tested, but no real endpoint was available; real S3 security posture is `BLOCKED`.
- SMTP is not configured. Queue production and the development inbox were verified, but external delivery, SPF/DKIM/DMARC and mailbox handling are `BLOCKED`.
- Docker and docker-compose are unavailable. Compose networking and the declared local attachment volume are `BLOCKED`.
- The workspace is not a Git repository. Commit signing, review history and Conventional Commit verification are `BLOCKED`; no commit was made.

## 6. OpenAPI security documentation

Every new endpoint documents authentication, its global permission key, project-level authorization, request/response schemas, validation rules, error responses and, where applicable, pagination/filter parameters and multipart constraints. The regenerated contract reports `41 paths / 59 operations / 61 schemas` and zero dangling references.

The nine formerly inherited Phase 1 schema references were registered through `ApiSuccessResponse` during the 2026-11-28 remediation. Evidence: `docs/evidence/PHASE-1-2-REMEDIATION-OPENAPI-ANALYSIS.log` and `docs/evidence/PHASE-1-2-OPENAPI-FIXED.json`.

## 7. Residual risk and final security position

Phase 2 authorization and input-handling controls are `ACCEPTED` on the disposable local stack. Release security acceptance remains `BLOCKED` until Docker/Compose, SMTP, S3-compatible storage, TLS/p95/Git evidence and the strict cross-cutting deviations are resolved or explicitly accepted. The inherited Phase 1 implementation verdict is now `PARTIALLY ACCEPTED`; its release verdict remains `BLOCKED`. No Phase 3 functionality was introduced and no database, repository or user data was destroyed.

## 8. 2026-11-28 remediation findings

| Finding                                                                              | Fix / current position                                                           | Evidence                                                                              | Status               |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------- |
| Project description accepted `5000` chars although SRS §2.5 allows `2000`            | Backend `MaxLength(2000)` and frontend `.max(2000)`; boundary regression tests   | `backend/test/phase2-policy-storage.spec.ts`, `frontend/tests/phase2-schemas.test.ts` | `VERIFIED`           |
| Archived-project attachment upload allowed for non-owner writers                     | Upload now calls `assertWritable`; archived manager/contributor receives `403`   | `attachments.service.ts`, `PHASE-2-REMEDIATION-BACKEND-E2E.log`                       | `VERIFIED`           |
| Invalid/cross-project/inactive assignee returned `403` instead of SRS §6.3 `422`     | `assertAssignee` throws `UnprocessableEntityException`; regression tests updated | `project-access.service.ts`, backend unit/E2E logs                                    | `VERIFIED`           |
| Stale legacy job-name expectations could mask real notification-contract regressions | Assertions now check `notification` jobs and current types/recipients            | `phase2-integration.spec.ts`, `phase2-security.spec.ts`, E2E 17/17                    | `VERIFIED`           |
| Nine dangling OpenAPI response refs                                                  | Registered with `ApiExtraModels` in the shared success decorator                 | OpenAPI analysis log — zero missing refs                                              | `VERIFIED`           |
| No DLQ for critical failed jobs                                                      | Failures recorded in `bullmq_jobs`; DLQ/admin replay not implemented             | source search                                                                         | `PARTIALLY VERIFIED` |
| Custom Redis guard instead of `@nestjs/throttler`                                    | Equivalent fail-closed Redis rate limiting verified; exact library absent        | guard source, `UNIT`, `E2E`                                                           | `PARTIALLY VERIFIED` |
| Dependency advisories                                                                | High advisories remain in production audit; no dependency changes applied        | `PHASE-1-2-REMEDIATION-AUDIT.log`                                                     | `PARTIALLY VERIFIED` |

**Implementation verdict:** Phase 2 functional controls `ACCEPTED`; overall SRS implementation `PARTIALLY ACCEPTED`. **Release verdict:** `BLOCKED`.
