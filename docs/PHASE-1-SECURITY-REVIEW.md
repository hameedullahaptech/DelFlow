# DelFlow Phase 1 security review (independent remediation)

**Verification date:** 2026-11-28 (UTC)  
**Scope:** SRS §§2.1–2.4, §3.1, §4, §6, §13–14. Companion design document: `docs/PHASE-1-SECURITY.md`.  
**Source of truth:** original `DelFlowSSD.docx.pdf`, SHA-256 `976c270a7d6f5308d1e770980f6bb18be0195b208400d5fabe417a7c36b04c7e`; decoded at `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt`.  
**Implementation verdict:** `PARTIALLY ACCEPTED`  
**Release verdict:** `BLOCKED`

## 1. Security decision

| Decision area                                                                                    | Verdict              |
| ------------------------------------------------------------------------------------------------ | -------------------- |
| Phase 1 functional authorization, session and token controls on disposable stack                 | `VERIFIED`           |
| Phase 1 security regression/E2E/browser verification                                             | `VERIFIED`           |
| Strict SRS mechanism conformance (`@nestjs/throttler`, `@Exclude`, DLQ, timestamp/partial index) | `PARTIALLY VERIFIED` |
| Release security acceptance                                                                      | `BLOCKED`            |

The release remains blocked by absent TLS/production evidence, no Docker/Compose, no real SMTP, no Git repository, absent p95 load evidence, and unresolved production dependency advisories. These are environmental/external and strict-conformance gaps, not hidden functional failures.

## 2. Trust boundaries and controls

```text
Browser ── HttpOnly cookies + CSRF header ──> Next.js BFF ── Bearer JWT ──> NestJS API
                                                                 ├─ PostgreSQL
                                                                 ├─ Redis cache/queues
                                                                 └─ worker ── dev inbox / SMTP (unverified)
```

- Authorization is recomputed by the backend from current DB state; frontend hiding is never the control.
- Refresh and reset tokens are stored only as SHA-256 hashes; access JWTs are HS256 with `iss`, `aud`, `sub`, `jti`, `exp`.
- Passwords use bcrypt cost 12; production config rejects TTL/cost overrides that would weaken the SRS policy.
- Global guard order is `RateLimitGuard` → `JwtAuthGuard` → `PermissionsGuard`.
- Prisma parameterized queries are used throughout; no raw SQL is used in application code.
- Structured logs and audit events use allow-listed fields and correlation IDs; no password, raw token, reset link or stack trace is emitted.

Evidence: `docs/evidence/PHASE-1-2-REMEDIATION-BACKEND-FULL-TEST.log`, `...-FRONTEND-FULL-TEST.log`, `docs/evidence/PHASE-1-REMEDIATION-BACKEND-E2E.log`, `docs/evidence/PHASE-1-2-REMEDIATION-PLAYWRIGHT.log`.

## 3. Findings corrected in this remediation

| ID           | Finding                                                                               | Fix                                                                                                                    | Regression evidence                                                                | Status     |
| ------------ | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------- |
| SEC-FIX-01   | Missing actor/request correlation in earlier admin audit events                       | `AuthAuditService` emits actor, target and active correlation ID; regression assertions added                          | `PHASE-1-REMEDIATION-BACKEND-E2E.log`; prior `PHASE-1-INDEPENDENT-AUDIT-REPORT.md` | `VERIFIED` |
| SEC-FIX-02   | Insecure CSRF fallback in BFF                                                         | fallback removed; mutating requests require matching cookie/header                                                     | frontend unit suite and 24/24 browser run                                          | `VERIFIED` |
| SEC-FIX-03   | Non-production overrides could violate exact auth policy in production                | production env validation rejects TTL/cost policy overrides                                                            | `UNIT`, `E2E`                                                                      | `VERIFIED` |
| API-FIX-01   | Nine response DTOs referenced in OpenAPI but not registered, leaving dangling `$ref`s | `ApiSuccessResponse` now applies `ApiExtraModels` to every response model                                              | `PHASE-1-2-REMEDIATION-OPENAPI-ANALYSIS.log`: `missingRefs: []`                    | `VERIFIED` |
| QUEUE-FIX-01 | Stale E2E expectations for legacy `task-notification`/`comment-mention` job names     | assertions updated to current `notification` jobs with `task_assigned`, `task_status_changed`, `comment_mention` types | `PHASE-2-REMEDIATION-BACKEND-E2E.log` 17/17                                        | `VERIFIED` |

No security control was removed or weakened to obtain a passing run.

## 4. Threat/control verification

| Threat                              | Control                                                                                             | Evidence                              | Status                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------- |
| Credential stuffing / enumeration   | generic 401, five-failure lockout, per-IP and per-email counters, Redis fail-closed                 | `UNIT`, `E2E`, `PW`                   | `VERIFIED`                                                                      |
| Refresh/replay/session fixation     | hashed single-use refresh tokens, rotation with revocation, `jti` blacklist, stale-tab invalidation | `UNIT`, `E2E`, `PW` logout            | `VERIFIED`                                                                      |
| JWT forgery / algorithm confusion   | pinned HS256, issuer/audience, production secret validation                                         | `UNIT`, `STATIC`                      | `VERIFIED`                                                                      |
| Privilege escalation / RBAC bypass  | current-DB permission union, system-role protection, last-super-admin guard, BFF 403                | `UNIT`, `E2E`, `PW` member journey    | `VERIFIED`                                                                      |
| CSRF on BFF writes                  | double-submit token with constant-time comparison, no permissive fallback                           | `UNIT`, `PW` reset/role/user journeys | `VERIFIED`                                                                      |
| Mass assignment / DTO abuse         | global whitelist and `forbidNonWhitelisted`                                                         | `UNIT`, `E2E`                         | `VERIFIED`                                                                      |
| Password/token disclosure           | safe Prisma selects, response DTOs, log redaction                                                   | `UNIT`, `E2E`, source search          | `PARTIALLY VERIFIED` — outcome safe; literal `@Exclude()` mechanism not present |
| Request abuse beyond auth endpoints | custom Redis-backed `RateLimitGuard`                                                                | `UNIT`, `E2E`                         | `PARTIALLY VERIFIED` — `@nestjs/throttler` not installed                        |
| Final email-job failure handling    | `bullmq_jobs` failure records and retry/backoff                                                     | `UNIT`, queue source                  | `PARTIALLY VERIFIED` — no DLQ/admin replay                                      |

## 5. Strict SRS deviations retained

1. **Response envelope:** SRS §6.1 shows a raw login example while §6 states sibling endpoints follow an envelope. The implementation uses `{ statusCode, data, requestId, timestamp }` uniformly. This is a deliberate, documented deviation with no identity/token gap.
2. **`@Exclude()`:** SRS §3.1 names class-transformer exclusion. The implementation instead uses narrow Prisma `select` allow-lists and explicit response DTOs. Verified outcome: no `passwordHash`, token hash, SMTP credential or reset token is returned.
3. **`@nestjs/throttler`:** SRS §3.1/§14 name this library. The implementation has an equivalent Redis-backed custom guard with stricter auth policy and fail-closed behavior. It is not reported as literal conformance.
4. **DLQ:** SRS §13.4 asks critical failed jobs to be published to a dead-letter queue for replay. Failed jobs are recorded in `bullmq_jobs`; no DLQ/replay endpoint exists.
5. **Database strictness:** Phase 1 migration uses `TIMESTAMP(3)` and a non-partial `deleted_at` index where SRS §4 asks for `timestamptz` and `WHERE deleted_at IS NULL`. No destructive migration was applied to alter existing databases.
6. **`common/` boundaries:** SRS §10 says `common/` must not import domain modules. Several common guards/decorators import permissions/users/redis modules. This is an architecture deviation, not a functional authorization failure.

## 6. Environment and external blockers

| Blocker                                | Status                          | Impact                                                                                                                |
| -------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Docker CLI/Compose absent              | `BLOCKED — ENVIRONMENT`         | Compose networking and production image runtime unverified                                                            |
| No production TLS/reverse-proxy config | `BLOCKED — ENVIRONMENT`         | SRS §3.1 HTTPS posture unverified                                                                                     |
| No p95/load-test evidence              | `BLOCKED — ENVIRONMENT`         | SRS §3.2 targets unverified                                                                                           |
| SMTP env empty                         | `BLOCKED — EXTERNAL DEPENDENCY` | Only development inbox verified; real delivery not claimed                                                            |
| No Git repository                      | `BLOCKED — ENVIRONMENT`         | No commit, PR review, signing or Conventional Commit history                                                          |
| Production dependency advisories       | `PARTIALLY VERIFIED`            | Multiple high advisories remain in `docs/evidence/PHASE-1-2-REMEDIATION-AUDIT.log`; no dependency remediation applied |

## 7. Final security position

Phase 1 functional/security controls are `VERIFIED` on the disposable local stack and the combined browser run is `VERIFIED`. Strict mechanism deviations and environmental/external gaps prevent `ACCEPTED` implementation or release status. No Phase 2–5 work was introduced by this review, and no commit was made.
