# DelFlow Phase 1 acceptance report

**Verification date:** 2026-11-27 (UTC)  
**Scope:** Phase 1 only — Authentication, Users, Roles, Permissions/RBAC, and the supporting BFF, email, database, Swagger, and test infrastructure.  
**Implementation source of truth:** `docs/PHASE-1-IMPLEMENTATION-PLAN.md`  
**Baseline SRS/TDD:** `docs/SRS-TDD.md`

> **Audit status:** This report records the earlier implementation verification and its saved evidence; it is not the current acceptance decision. The later independent audit at [PHASE-1-INDEPENDENT-AUDIT-REPORT.md](PHASE-1-INDEPENDENT-AUDIT-REPORT.md) superseded its overall PASS. The 2026-11-28 independent remediation addendum below now supersedes the earlier `NOT ACCEPTED — BLOCKED` implementation verdict with `PARTIALLY ACCEPTED`; the release verdict remains `BLOCKED`. See [PHASE-1-2-RELEASE-READINESS.md](PHASE-1-2-RELEASE-READINESS.md).

## 0. 2026-11-28 independent remediation addendum

**Source of truth:** original `DelFlowSSD.docx.pdf`, SHA-256 `976c270a7d6f5308d1e770980f6bb18be0195b208400d5fabe417a7c36b04c7e`; direct decode `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt`.

| Decision                                                       | Verdict              |
| -------------------------------------------------------------- | -------------------- |
| Phase 1 functional/security implementation on disposable stack | `PARTIALLY ACCEPTED` |
| Phase 1 release                                                | `BLOCKED`            |

Fresh verification on 2026-11-28: backend `23 suites / 342 tests`, frontend `19 suites / 60 tests`, backend integration/security `15/15`, browser journeys `24/24` total (`6` Phase 1), Prisma schema valid and up to date, lint/typecheck/build exit 0, and generated OpenAPI `41 paths / 59 operations / 61 schemas` with zero dangling refs. Evidence: `docs/evidence/PHASE-1-2-REMEDIATION-BACKEND-FULL-TEST.log`, `...-FRONTEND-FULL-TEST.log`, `docs/evidence/PHASE-1-REMEDIATION-BACKEND-E2E.log`, `docs/evidence/PHASE-1-2-REMEDIATION-PLAYWRIGHT.log`, `docs/evidence/PHASE-1-2-REMEDIATION-OPENAPI-ANALYSIS.log`.

Previously confirmed audit defects were fixed and re-verified: missing audit actor/request correlation, insecure CSRF fallback, production auth-policy overrides, and nine dangling OpenAPI response-schema refs. Full detail is in [PHASE-1-REQUIREMENTS-TRACEABILITY.md](PHASE-1-REQUIREMENTS-TRACEABILITY.md) and [PHASE-1-SECURITY-REVIEW.md](PHASE-1-SECURITY-REVIEW.md). Release remains blocked by absent Docker/Compose, TLS/production evidence, p95 measurements, real SMTP, Git history, unresolved dependency advisories, and documented strict SRS mechanism deviations. No commit was made.

## 0.1 2026-11-29 dependency and strict-mechanism addendum

**Source of truth:** the same hash-verified authoritative PDF decode used by the combined review. This addendum updates only the dependency-advisory and strict-mechanism wording above; the historical Phase 1 implementation evidence and verdicts are preserved unchanged.

| Decision                                                         | Verdict                                                                |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Dependency security (production advisories)                      | `DEPENDENCY SECURITY VERDICT: REMEDIATED AND VERIFIED FOR PHASE 1/2.`  |
| DLQ / timestamp semantics / partial indexes / `common/` boundary | `IMPLEMENT REQUIRED SRS MECHANISM` (all four implemented and verified) |
| Phase 1 functional/security implementation                       | `PARTIALLY ACCEPTED` (unchanged)                                       |
| Phase 1 release                                                  | `BLOCKED` (unchanged)                                                  |

The 29 baseline advisories (10 high, 18 moderate, 1 low) were remediated with targeted upgrades/overrides; two fresh `pnpm audit --prod --json` runs exited `0` with zero advisories and 319 production dependencies. No `audit --fix`, blind override, downgrade or broad forced upgrade was used. A shared worker dependency-injection regression exposed after the `common/` refactor was fixed in `backend/src/workers/worker.module.ts` and guarded by `backend/test/common-boundary.spec.ts`; the post-fix backend gates are lint, typecheck, build and 24 suites / 352 unit tests, all exit `0`. Fresh Phase 1 full-schema E2E passed 15/15 on a disposable database, and the final full browser run passed 24/24 overall including the six Phase 1 journeys. Exact decisions, SRS wording and evidence are in `docs/PHASE-1-2-DEPENDENCY-SECURITY-REVIEW.md`, `docs/PHASE-1-2-FOUR-MECHANISMS-REVIEW.md` and `docs/evidence/PHASE-1-2-REMEDIATION-DB-VERIFICATION-INDEX-20261129.md`. The earlier sentence about "unresolved dependency advisories" and "documented strict SRS mechanism deviations" is historical; Docker, TLS, p95, SMTP, Git and the three owner decisions (`@Exclude()`, `@nestjs/throttler`, raw §6.1 login envelope) remain open. No commit was made.

## 1. Acceptance decision

| Area                                                                 | Status      |
| -------------------------------------------------------------------- | ----------- |
| Phase 1 functional implementation and automated verification         | **PASS**    |
| Swagger/OpenAPI contract completeness                                | **PASS**    |
| Backend/frontend/integration/E2E tests and measured service coverage | **PASS**    |
| Static evidence that no Phase 2 functionality was introduced         | **PASS**    |
| Docker Compose runtime verification                                  | **BLOCKED** |
| Real SMTP delivery verification                                      | **BLOCKED** |
| Git commit/Conventional Commit history verification                  | **BLOCKED** |
| Functional failures remaining                                        | **NONE**    |

**Overall:** Phase 1 is accepted for implementation scope. The three BLOCKED items are environmental, not code defects: Docker is not installed, no SMTP credentials were provided, and the workspace is not a Git repository. All Phase 1 functionality was exercised against isolated PostgreSQL and Redis instances and a live Next.js BFF/API/worker stack.

No commit was created. Phase 2 was not started and must not start without explicit user approval.

## 2. Verification environment

### Isolated runtime used for integration, E2E, and browser verification

| Setting                     | Value                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `NODE_ENV`                  | `development`                                                                           |
| API                         | `http://127.0.0.1:4000`, prefix `/api/v1`                                               |
| Frontend/BFF                | `http://127.0.0.1:3000`                                                                 |
| PostgreSQL                  | `postgresql://delflow@127.0.0.1:55433/delflow_phase1_test?schema=public`                |
| Redis                       | `127.0.0.1:55890`; cache DB `0`, queue DB `1`                                           |
| `ENABLE_DEV_MAIL_INBOX`     | `true`                                                                                  |
| `BCRYPT_ROUNDS`             | `4` for verification speed only; production/default remains `12`                        |
| `RATE_LIMIT_DEV_MULTIPLIER` | `50`, non-production only; production always uses the literal decorator limits          |
| Bootstrap admin             | `admin@phase1.test` / `AdminPass1!`                                                     |
| Playwright                  | `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000`, `E2E_API_URL=http://127.0.0.1:4000/api/v1` |

The dev-inbox password-reset journey was enabled with `E2E_SKIP_DEV_INBOX=0`. In production, `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASSWORD` are mandatory; no simulated inbox endpoint is exposed.

### Cleanup

API, worker, frontend, PostgreSQL, and Redis processes were stopped after verification. Ports `3000`, `4000`, `55433`, and `55890` are closed. The temporary debug file was deleted. No `.env` file was created and no credentials were written to the workspace. Evidence: `docs/evidence/13-cleanup.log`.

## 3. Evidence index

| Evidence                                | Contents                                                            |
| --------------------------------------- | ------------------------------------------------------------------- |
| `docs/evidence/01-format-check.log`     | Final `pnpm format:check`                                           |
| `docs/evidence/02-lint.log`             | Final `pnpm lint`                                                   |
| `docs/evidence/03-typecheck.log`        | Final `pnpm typecheck`                                              |
| `docs/evidence/04-unit-tests.log`       | Final backend and frontend unit test run                            |
| `docs/evidence/05-coverage.log`         | Final backend `*.service.ts` coverage run                           |
| `docs/evidence/06-backend-e2e.log`      | Isolated PostgreSQL/Redis integration and security E2E              |
| `docs/evidence/07-build.log`            | Production backend and frontend build                               |
| `docs/evidence/08-openapi-generate.log` | Swagger/OpenAPI generation                                          |
| `docs/evidence/09-playwright.log`       | Final six-journey browser E2E run                                   |
| `docs/evidence/10-database.log`         | Prisma validate/generate/deploy, idempotent seed, bootstrap, status |
| `docs/evidence/11-environment.log`      | Docker, Git, SMTP, and port environment evidence                    |
| `docs/evidence/12-scope-audit.log`      | Static audit of controllers, models, pages, BFF routes, processors  |
| `docs/evidence/13-cleanup.log`          | Process/port cleanup confirmation                                   |
| `docs/api/phase-1-openapi.json`         | Generated OpenAPI 3.0 contract                                      |
| `docs/PHASE-1-SECURITY.md`              | Security design and operational controls                            |

All commands exited `0` except environment capability probes that are explicitly reported as BLOCKED.

## 4. Requirement traceability and acceptance

| Requirement                                                                                                 | Implementation evidence                                                                                  | Verification evidence                                                                      | Status  |
| ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------- |
| Phase 1 implementation plan with requirements, modules, pages, DB, endpoints, security, tests, traceability | `docs/PHASE-1-IMPLEMENTATION-PLAN.md`                                                                    | Reviewed against SRS/TDD; plan updated to match final BFF/CSRF implementation              | PASS    |
| Seven Phase 1 tables in a new migration; baseline untouched                                                 | `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261127000000_add_phase1_auth/migration.sql` | 10-database log: schema valid, 2 migrations, no pending migrations, baseline still applied | PASS    |
| bcrypt password hashing with production cost 12                                                             | `backend/src/modules/auth/auth.service.ts`, `backend/src/config/configuration.ts`, `.env.example`        | Unit/security tests and config validation; verification override documented                | PASS    |
| JWT `jti`, 15-minute access expiry, 7-day refresh expiry, SHA-256 token hashes                              | `backend/src/common/services/token.service.ts`, `auth.service.ts`, `refresh_tokens` model                | `token.service.spec.ts`, `auth.service.spec.ts`, integration/security E2E                  | PASS    |
| Refresh rotation, single use, replay detection, logout revocation                                           | `auth.service.ts`, `RefreshToken` persistence with transaction                                           | `auth.service.spec.ts`, `phase1-integration.spec.ts`, `phase1-security.spec.ts`            | PASS    |
| Redis access-token blacklist and failed-login lockout                                                       | Redis service, `JwtAuthGuard`, `auth.service.ts`                                                         | Guard/auth unit tests and security integration E2E                                         | PASS    |
| Generic forgot-password response, single-use reset token, professional HTML email                           | `auth.controller.ts`, `email.service.ts`, reset template                                                 | `auth.service.spec.ts`, `email.service.spec.ts`, Playwright dev-inbox reset journey        | PASS    |
| BullMQ email queue, SMTP adapter, safe development adapter, retry/failed-job logging                        | `backend/src/queues`, `backend/src/workers`, `email-processor.registrar.ts`                              | Worker live delivery to dev inbox; failed-job logging unit coverage                        | PASS    |
| Real SMTP transport with configured credentials                                                             | SMTP adapter present                                                                                     | No host/user/password available; development inbox used instead                            | BLOCKED |
| Users endpoints, profile ownership/IDOR protection, safe serialization                                      | `backend/src/modules/users`, `users.controller.ts`                                                       | `users.service.spec.ts`, integration/security E2E, Playwright users/profile journey        | PASS    |
| Roles endpoints, assignment/removal, system-role protection, last-super-admin protection                    | `backend/src/modules/roles`, `roles.controller.ts`                                                       | `roles.service.spec.ts`, integration/security E2E, Playwright role-assignment journey      | PASS    |
| Static permission catalog, idempotent seed, effective permissions from live DB                              | `backend/src/modules/permissions`, `prisma/seed.ts`                                                      | 10-database log: seed twice = `22 permissions and 2 system roles`; permissions tests       | PASS    |
| RBAC guards and backend-authoritative authorization                                                         | Guard order `RateLimitGuard` -> `JwtAuthGuard` -> `PermissionsGuard`; `@RequirePermissions()`            | `guards.spec.ts`, member 403 assertions in security E2E and Playwright                     | PASS    |
| HttpOnly BFF cookies, CSRF double-submit, silent single-flight refresh, multi-tab safety                    | `frontend/src/lib/server/session.ts`, `frontend/src/lib/session.ts`, `SessionRefreshGate`                | `frontend/tests/session.test.ts`, new gate test, Playwright login/logout/reset journeys    | PASS    |
| Admin UI exposes reachable create/update/deactivate/reactivate/assign actions behind permission checks      | `users-view.tsx`, `roles-view.tsx`, new edit dialogs                                                     | `users.test.tsx`, `roles.test.tsx`, Playwright admin journeys                              | PASS    |
| Swagger metadata/DTOs on every Phase 1 endpoint and generated contract                                      | Controller/DTO decorators, `scripts/generate-openapi.ts`, `docs/api/phase-1-openapi.json`                | 17 paths / 24 operations / 10 schemas; 0 operations missing summary, tags, responses       | PASS    |
| Safe structured auth/admin audit logging; no Phase 3 Activity Logs                                          | `auth-audit.service.ts`, `json-logger.service.ts`, `correlation-context.service.ts`                      | `auth-audit.service.spec.ts`, new stack-redaction test, no `"stack"` in final logs         | PASS    |
| Mandatory backend unit/integration/security tests                                                           | `backend/test/**`                                                                                        | 17 suites / 187 tests; 2 E2E suites / 15 tests                                             | PASS    |
| Mandatory frontend unit tests and Playwright E2E                                                            | `frontend/tests/**`, `e2e/phase-1.spec.ts`                                                               | 13 suites / 34 tests; 6 browser journeys passed                                            | PASS    |
| Measured backend `*.service.ts` coverage; 80% target                                                        | Jest coverage configuration                                                                              | All files 100% statements, 99.13% branches, 100% functions, 100% lines                     | PASS    |
| No Phase 2 controllers, pages, models, BFF proxy routes, or processors                                      | Static scope audit                                                                                       | 12-scope-audit log; only the email processor is registered                                 | PASS    |
| Docker Compose runtime verification                                                                         | Compose files present                                                                                    | `docker` command unavailable; static-only verification                                     | BLOCKED |
| Git commit and Conventional Commit history                                                                  | No repository initialized                                                                                | `git rev-parse` reports not a git repository; changes intentionally uncommitted            | BLOCKED |

## 5. Verification results

### 5.1 Complete final re-run

| Check                                                 | Result                                                                  | Exit |
| ----------------------------------------------------- | ----------------------------------------------------------------------- | ---- |
| `pnpm format:check`                                   | All matched files use Prettier code style                               | 0    |
| `pnpm lint`                                           | Backend and frontend lint done, zero warnings                           | 0    |
| `pnpm typecheck`                                      | Backend and frontend typecheck done                                     | 0    |
| `pnpm test`                                           | Backend 17/17 suites, 187/187 tests; frontend 13/13 suites, 34/34 tests | 0    |
| `pnpm test:coverage`                                  | Backend 17/17 suites, 187/187 tests; coverage table below               | 0    |
| `pnpm --filter @delflow/backend test:e2e`             | 2/2 suites, 15/15 tests against isolated PostgreSQL/Redis               | 0    |
| `pnpm build`                                          | Backend and frontend production builds succeeded                        | 0    |
| `pnpm --filter @delflow/backend openapi:generate`     | Contract regenerated and Prettier-formatted                             | 0    |
| `npx playwright test`                                 | 6 passed, 0 failed in 1.6 minutes                                       | 0    |
| Prisma validate/generate/deploy/seed/bootstrap/status | All succeeded; idempotent results                                       | 0    |

### 5.2 Measured coverage

| File                                             | Statements | Branches   | Functions | Lines    |
| ------------------------------------------------ | ---------- | ---------- | --------- | -------- |
| `common/services/auth-audit.service.ts`          | 100%       | 100%       | 100%      | 100%     |
| `common/services/clock.service.ts`               | 100%       | 100%       | 100%      | 100%     |
| `common/services/correlation-context.service.ts` | 100%       | 50%        | 100%      | 100%     |
| `common/services/token.service.ts`               | 100%       | 100%       | 100%      | 100%     |
| `modules/auth/auth.service.ts`                   | 100%       | 100%       | 100%      | 100%     |
| `modules/email/email-queue.service.ts`           | 100%       | 100%       | 100%      | 100%     |
| `modules/email/email.service.ts`                 | 100%       | 100%       | 100%      | 100%     |
| `modules/permissions/permissions.service.ts`     | 100%       | 100%       | 100%      | 100%     |
| `modules/roles/roles.service.ts`                 | 100%       | 100%       | 100%      | 100%     |
| `modules/users/users.service.ts`                 | 100%       | 100%       | 100%      | 100%     |
| **All files**                                    | **100%**   | **99.13%** | **100%**  | **100%** |

Every explicitly targeted Phase 1 service is 100% on all four metrics. The aggregate branch percentage is below 100% only because of one defensive branch in the Phase 0 correlation-context service; it remains above the 80% target.

### 5.3 Database and seed evidence

- Prisma schema validation and client generation succeeded.
- `prisma migrate deploy` reported 2 migrations and no pending migrations.
- The applied Phase 0 baseline was not modified or reset.
- The new migration `20261127000000_add_phase1_auth` adds `users`, `refresh_tokens`, `password_reset_tokens`, `roles`, `permissions`, `user_roles`, and `role_permissions`.
- Seed was executed twice. Both runs reported: `Phase 1 seed complete: 22 permissions and 2 system roles are present.`
- No administrator is auto-seeded. `bootstrap:admin` was idempotent: `Bootstrap admin already exists; super_admin role verified: admin@phase1.test`.
- Final `prisma migrate status`: `Database schema is up to date!`

### 5.4 Generated OpenAPI contract

`docs/api/phase-1-openapi.json` is OpenAPI `3.0.0` with **17 paths**, **24 operations**, and **10 schemas**. A structural check found **0 operations** missing a summary, tag, or responses.

| Method | Path                                 | Summary                                                                       | Tag               |
| ------ | ------------------------------------ | ----------------------------------------------------------------------------- | ----------------- |
| GET    | `/api/v1/permissions`                | List the centralized permission catalog                                       | Permissions       |
| GET    | `/api/v1/users/me`                   | Get the current authenticated user profile                                    | Users             |
| PATCH  | `/api/v1/users/me`                   | Update the current user profile                                               | Users             |
| GET    | `/api/v1/users`                      | List users with pagination and filters                                        | Users             |
| POST   | `/api/v1/users`                      | Create a user with the member role                                            | Users             |
| GET    | `/api/v1/users/{id}`                 | Get a user by identifier                                                      | Users             |
| PATCH  | `/api/v1/users/{id}`                 | Update a user                                                                 | Users             |
| DELETE | `/api/v1/users/{id}`                 | Soft-delete a user                                                            | Users             |
| POST   | `/api/v1/users/{id}/deactivate`      | Deactivate a user                                                             | Users             |
| POST   | `/api/v1/users/{id}/reactivate`      | Reactivate a user                                                             | Users             |
| GET    | `/api/v1/health`                     | Report API health and dependency connectivity                                 | Health            |
| GET    | `/api/v1/roles`                      | List roles with permissions and assigned-user counts                          | Roles             |
| POST   | `/api/v1/roles`                      | Create a custom role                                                          | Roles             |
| PATCH  | `/api/v1/roles/{id}`                 | Update a custom role and its permissions                                      | Roles             |
| DELETE | `/api/v1/roles/{id}`                 | Delete a custom role; system roles are protected                              | Roles             |
| POST   | `/api/v1/roles/{id}/assign/{userId}` | Assign a role to a user                                                       | Roles             |
| DELETE | `/api/v1/roles/{id}/assign/{userId}` | Remove a role from a user                                                     | Roles             |
| GET    | `/api/v1/email/dev-messages/latest`  | Return the latest simulated development email (never available in production) | Development email |
| POST   | `/api/v1/auth/login`                 | Authenticate with email and password                                          | Auth              |
| POST   | `/api/v1/auth/logout`                | Revoke the current refresh token and blacklist the access token               | Auth              |
| POST   | `/api/v1/auth/refresh`               | Rotate a single-use refresh token                                             | Auth              |
| POST   | `/api/v1/auth/forgot-password`       | Request a password reset link with a generic response                         | Auth              |
| POST   | `/api/v1/auth/reset-password`        | Reset a password with a single-use reset token                                | Auth              |
| GET    | `/api/v1/auth/me`                    | Get the authenticated user without requiring an RBAC permission               | Auth              |

### 5.5 Browser E2E journeys

All six Playwright journeys passed against the live BFF/API/worker stack:

1. Unauthenticated protected routes redirect to login.
2. Bootstrap admin signs in and can view users and profile.
3. Admin creates a custom role, assigns a role to a user, and lists roles.
4. `[dev-inbox]` Forgot password, reset, and sign in with the new password.
5. Logout clears the session and protected routes redirect again.
6. Member account sees no privileged actions and the API returns `403`.

## 6. Fixes made during final audit

Three audit findings were corrected and all affected checks were re-run:

1. **Expired access token on a full server-rendered protected page load:** added `SessionRefreshGate` (`frontend/src/components/auth/session-refresh-gate.tsx`). It asks the BFF `/auth/me` route to refresh through the HttpOnly refresh cookie, then re-renders the server layout; failed recovery redirects to `/login`. Covered by `frontend/tests/session-refresh-gate.test.tsx` and the final Playwright run.
2. **Stack traces could be written to structured logs:** `JsonLoggerService` now removes `stack` from errors and nested metadata. Covered by a new test in `backend/test/correlation.spec.ts`; final evidence logs contain no `"stack"` fields.
3. **Admin update APIs existed but UI update actions were unreachable:** added `EditUserDialog` and `EditRoleDialog` and wired permission-gated Edit buttons into the Users and Roles views. Covered by new assertions in `frontend/tests/users.test.tsx` and `frontend/tests/roles.test.tsx`.

Security documentation was updated to reflect the refresh gate, stack redaction, and Redis-backed development inbox. The implementation plan was updated to reflect native `fetch` in the BFF and the `delflow_csrf` cookie name.

## 7. SRS comparison and Phase 2 boundary

Phase 1 implements exactly the four SRS modules in scope: authentication, users, roles, and permissions/RBAC. The following SRS areas remain deferred and were not implemented, stubbed, or given fake endpoints:

- Projects and project membership.
- Tasks, comments, and attachments.
- Notification inbox.
- Dashboard business metrics (`/dashboard` is informational only).
- Reports and global search.
- Activity feed (Phase 3).
- Settings.

Static audit evidence (`docs/evidence/12-scope-audit.log`) shows:

- Backend controllers only: `auth`, `email/dev-messages`, `health`, `permissions`, `roles`, `users`.
- Prisma models only: `User`, `RefreshToken`, `PasswordResetToken`, `Role`, `Permission`, `UserRole`, `RolePermission`.
- Frontend pages only: root, `dashboard`, `profile`, `roles`, `users`, `login`, `forgot-password`, `reset-password`.
- BFF routes only: auth, csrf, health, permissions, profile, roles proxy, users proxy.
- One registered BullMQ processor: the Phase 1 email processor.
- No Phase 2/3 feature hits in controllers, Prisma models, pages, or BFF routes.

Minor accepted drift from the original plan is documented and does not expand scope: the BFF uses native `fetch` rather than Axios; the CSRF cookie is `delflow_csrf`; `AuthAuditService` is an internal service rather than a separate module; future permission strings and Phase 0 queue names exist as constants without endpoints, pages, or behavior.

## 8. Explicit BLOCKED items

| Item                     | Evidence and honest status                                                                                                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Docker Compose runtime   | `docker --version` and `docker compose version` both fail with `The term 'docker' is not recognized`. Compose files were reviewed statically; containers were not started. Isolated native PostgreSQL/Redis were used instead. |
| Real SMTP delivery       | `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASSWORD` are empty in the template and no real credentials were supplied. The Redis-backed development inbox processed reset mail in verification. No real delivery is claimed.           |
| Git/Conventional Commits | `git rev-parse --is-inside-work-tree` reports `fatal: not a git repository`. Nothing was committed and no commit-history convention check was possible.                                                                        |

These items are recorded as BLOCKED rather than PASS. They do not invalidate the functional evidence above, but they must be re-run in an environment that provides Docker, SMTP credentials, and an initialized Git repository if the acceptance checklist requires them.

## 9. Startup instructions

### 9.1 Normal local startup

Run from the repository root on Windows PowerShell:

```powershell
pnpm install
copy .env.example .env
# Edit .env: set PostgreSQL credentials, DATABASE_URL, JWT_ACCESS_SECRET,
# JWT_REFRESH_SECRET, FRONTEND_URL, CORS_ORIGINS, and SMTP values.
# Keep BCRYPT_ROUNDS=12 and ENABLE_DEV_MAIL_INBOX=false outside local simulation.

pnpm docker:up
pnpm db:generate
pnpm db:migrate
pnpm --filter @delflow/backend db:seed
pnpm --filter @delflow/backend bootstrap:admin

# Terminal 1: backend API + frontend BFF
pnpm dev

# Terminal 2: email worker
pnpm --filter @delflow/backend dev:worker
```

The API is available at `http://localhost:4000/api/v1`, Swagger at `http://localhost:4000/api/docs`, and the frontend at `http://localhost:3000`. Provide bootstrap admin credentials through the command environment or its prompt; there are no default credentials.

Useful verification commands:

```powershell
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm test:coverage
pnpm --filter @delflow/backend test:e2e
pnpm --filter @delflow/backend openapi:generate
pnpm build
npx playwright test
```

### 9.2 Exact isolated verification stack

The final evidence was produced with these values:

```powershell
$env:NODE_ENV='development'
$env:APP_NAME='DelFlow'
$env:APP_URL='http://127.0.0.1:4000'
$env:FRONTEND_URL='http://127.0.0.1:3000'
$env:API_PORT='4000'
$env:API_PREFIX='api/v1'
$env:DATABASE_URL='postgresql://delflow@127.0.0.1:55433/delflow_phase1_test?schema=public'
$env:REDIS_HOST='127.0.0.1'
$env:REDIS_PORT='55890'
$env:REDIS_DB_CACHE='0'
$env:REDIS_DB_QUEUE='1'
$env:JWT_ACCESS_SECRET='phase1-verification-access-secret-32'
$env:JWT_REFRESH_SECRET='phase1-verification-refresh-secret-32'
$env:CORS_ORIGINS='http://127.0.0.1:3000'
$env:ENABLE_DEV_MAIL_INBOX='true'
$env:BCRYPT_ROUNDS='4'
$env:RATE_LIMIT_DEV_MULTIPLIER='50'
$env:LOG_LEVEL='info'
```

Frontend/BFF environment:

```powershell
$env:NODE_ENV='development'
$env:API_INTERNAL_URL='http://127.0.0.1:4000/api/v1'
$env:NEXT_PUBLIC_API_URL='http://127.0.0.1:4000/api/v1'
$env:FRONTEND_URL='http://127.0.0.1:3000'
```

Playwright environment:

```powershell
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:3000'
$env:E2E_API_URL='http://127.0.0.1:4000/api/v1'
$env:E2E_ADMIN_EMAIL='admin@phase1.test'
$env:E2E_ADMIN_PASSWORD='AdminPass1!'
$env:E2E_SKIP_DEV_INBOX='0'
```

Run the API, worker, and frontend as separate processes, then run the verification commands listed in section 9.1. Stop the worker before re-running backend E2E so the live worker does not share the queue Redis DB with the test app; this was done for the final passing run.

## 10. Final handoff statement

At the time this report was written, the recorded implementation checks passed with the listed environmental limitations. Its results are historical and do not establish the current independent acceptance decision. See `docs/PHASE-1-INDEPENDENT-AUDIT-REPORT.md`. No Phase 2 code was added and no commit was made.
