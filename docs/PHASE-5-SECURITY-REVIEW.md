# DelFlow Phase 5 security review — hardening

**Verification window:** 2026-11-29 to 2026-11-30  
**Scope:** SRS §12 Phase 5 hardening — production configuration, validation, observability, caching/queue boundaries, Docker/CI artifacts and the supporting test suite.  
**Source of truth:** original `DelFlowSSD.docx.pdf` SHA-256 `976C270A7D6F5308D1E770980F6BB18BE0195B208400D5FABE417A7C36B04C7E`; verified extracts are recorded in `docs/evidence/PHASE-5-BASELINE-INSPECTION.log`.  
**Related records:** [PHASE-5-IMPLEMENTATION-PLAN.md](PHASE-5-IMPLEMENTATION-PLAN.md), [PHASE-5-REQUIREMENTS-TRACEABILITY.md](PHASE-5-REQUIREMENTS-TRACEABILITY.md), [PHASE-5-ACCEPTANCE-REPORT.md](PHASE-5-ACCEPTANCE-REPORT.md), [PHASE-5-OPERATIONS-RUNBOOK.md](PHASE-5-OPERATIONS-RUNBOOK.md), [PHASE-5-REMEDIATION-REPORT.md](PHASE-5-REMEDIATION-REPORT.md), [PHASE-5-OUTSTANDING-ISSUES.md](PHASE-5-OUTSTANDING-ISSUES.md).

> **Inherited verdicts are unchanged.** Phase 1 remains `Partially accepted` / `BLOCKED`; Phase 2 remains `Accepted on disposable local stack, subject to inherited qualifications` / `BLOCKED`; Phase 3 remains `Accepted on disposable local stack with partially verified qualifications` / `BLOCKED`; Phase 4 remains `PARTIALLY ACCEPTED` / `BLOCKED`. This review does not reverse, supersede or satisfy those gates.

## 1. Security decision table

Security decision verdict values are limited to `ACCEPTED`, `NOT ACCEPTED` and `BLOCKED`. Rows with partial local evidence are recorded as `BLOCKED` when runtime or owner proof is unavailable. The separate implementation posture label `PARTIALLY ACCEPTED` used in the independent audit and acceptance report is not a security decision verdict and is not treated as owner approval. Requirement-level `PARTIALLY VERIFIED` statuses are recorded in §1.1.

| Decision area                                         | Verdict        | Basis or limitation                                                                                                                                                                                                                                     |
| ----------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inherited Phase 1 independent audit acceptance        | `NOT ACCEPTED` | The inherited audit verdict remains **NOT ACCEPTED — BLOCKED**; Phase 5 adds candidate evidence only.                                                                                                                                                   |
| Inherited Phase 1/2/3 live verification prerequisites | `BLOCKED`      | Phase 5 did not reverse inherited Docker, TLS, SMTP, S3, Git or p95 prerequisites.                                                                                                                                                                      |
| Phase 4 release acceptance                            | `BLOCKED`      | Phase 5 does not change the Phase 4 owner decision.                                                                                                                                                                                                     |
| Password hashing policy (bcrypt cost 12)              | `ACCEPTED`     | Production validation rejects any explicit `BCRYPT_ROUNDS` other than 12; configuration default is 12; config test asserts the value.                                                                                                                   |
| Refresh/reset token hashing (SHA-256)                 | `ACCEPTED`     | `TokenService.hashToken()` hashes with SHA-256; auth flows store and compare hashes only.                                                                                                                                                               |
| Helmet, CSP, HSTS, frameguard and CORS allow-list     | `ACCEPTED`     | Production CSP removes inline script/style permission, HSTS is enabled, frameguard is deny, referrer policy is no-referrer, and CORS uses `config.corsOrigins`.                                                                                         |
| Swagger exposure                                      | `ACCEPTED`     | Swagger is mounted only when explicitly enabled; production startup no longer mounts it. Local OpenAPI generation remains available as a build-time artifact.                                                                                           |
| DTO validation and manual output sanitization         | `BLOCKED`      | Input validation remains accepted. A global manual sanitizer now removes obvious secret keys, but literal `@Exclude()` is absent and APV-02/BLK-17 remains pending owner decision.                                                                      |
| Rate limiting                                         | `BLOCKED`      | The inherited custom guard now has a global default, fail-closed Redis behavior, hashed scoped keys, a trusted-proxy allow-list and an atomic counter, but `@nestjs/throttler` is absent, APV-03/BLK-18 is pending and live Redis proof is unavailable. |
| RBAC and guard order                                  | `ACCEPTED`     | Global guard order unchanged; production now fails closed when route permission metadata is absent; health routes are deliberately public and readiness returns raw JSON with 503.                                                                      |
| SQL injection boundary                                | `ACCEPTED`     | Raw SQL inventory uses `$queryRaw` templates and `Prisma.sql` bound parameters; no user input is interpolated into SQL text.                                                                                                                            |
| Secret handling                                       | `ACCEPTED`     | Secrets remain environment-only; production rejects placeholder JWT/database/download-token secrets, requires SMTP host/from and complete S3 config; no value printed.                                                                                  |
| Structured logs, request IDs and redaction            | `ACCEPTED`     | JSON logger, correlation context, BFF request-ID forwarding/body/header, value-level redaction and queue-job redaction tests pass; debug is suppressed in production.                                                                                   |
| Cache isolation, invalidation and failure behavior    | `BLOCKED`      | Permissions/profile/dashboard cache-aside and invalidation are unit-tested with mocked Redis failure; no live Redis or cross-instance invalidation evidence is available.                                                                               |
| Queue retry, DLQ and worker monitoring                | `BLOCKED`      | Retry/backoff, redacted DLQ writes and idempotent worker monitoring are unit-tested; real distributed worker execution remains an inherited qualification.                                                                                              |
| Combined backend E2E                                  | `BLOCKED`      | Fresh run failed at database initialization; inherited foreign-key cleanup failure is preserved as historical evidence.                                                                                                                                 |
| Playwright runtime verification                       | `BLOCKED`      | 44 tests in 4 files were discovered statically; no authorized running stack was available.                                                                                                                                                              |
| Docker/Compose runtime verification                   | `BLOCKED`      | Docker and Compose CLIs are unavailable; only static artifacts were prepared.                                                                                                                                                                           |
| Hosted CI/CD, Git history and deployment verification | `BLOCKED`      | No Git repository, push, `GITHUB_TOKEN`, protected environment or deployment target; workflows fail closed.                                                                                                                                             |
| Real SMTP/S3 and production TLS/reverse proxy         | `BLOCKED`      | No provider credentials, endpoint or reverse-proxy evidence; no external resource was contacted.                                                                                                                                                        |
| Static TLS/reverse-proxy checklist                    | `BLOCKED`      | `docs/PHASE-5-TLS-CHECKLIST.md` is static guidance with explicit non-claims; it does not terminate TLS or close BLK-10/BLK-11.                                                                                                                          |
| Repository formatting gate                            | `BLOCKED`      | Final `format:check` exit `1` solely for eight inherited out-of-scope files; all Phase 5 files pass the additive scoped gate.                                                                                                                           |
| Overall release security acceptance                   | `BLOCKED`      | Blocked by inherited gates, unresolved runtime/performance/infrastructure evidence, missing external providers, absent Git history and inherited documentation gaps.                                                                                    |

The independent audit's verified findings were either remediated locally, partially remediated with explicit residual risk, or carried forward unchanged in `docs/evidence/PHASE-5-REMEDIATION-MATRIX.csv`. `BLOCKED` rows reflect inherited, environmental, external or owner-decision prerequisites, not a claim that an exploit succeeded. No remediation action is represented as owner acceptance or runtime proof.

### 1.1 Partially verified requirements

| Requirement    | Status               | Qualification                                                                                                                                             |
| -------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P5-SEC-05      | `PARTIALLY VERIFIED` | Manual output sanitization is implemented and tested; literal APV-02 `@Exclude()` compliance remains pending.                                             |
| P5-SEC-06      | `PARTIALLY VERIFIED` | Hardened custom Redis throttling is configured and unit-tested; `@nestjs/throttler` is absent and a live Redis instance was unavailable.                  |
| P5-CACHE-01–04 | `PARTIALLY VERIFIED` | Prefixes, TTLs, isolation, invalidation and degradation paths are covered in tests; live Redis hit/miss/expiry and concurrent behavior remain unverified. |
| P5-ERR-03      | `CARRIED FORWARD`    | DLQ redaction and retry metadata are tested; separate named DLQ transport and real distributed failure behavior remain `CH-04` / `RPT-10` qualifications. |
| P5-SCAL-01–03  | `PARTIALLY VERIFIED` | Stateless and worker-separation artifacts are prepared; production autoscaling and independent worker runtime are not exercised.                          |
| P5-OPS-01      | `PARTIALLY VERIFIED` | Health/readiness and safe log visibility are implemented; external monitoring connectivity is unavailable.                                                |
| P5-DEP-01–05   | `PARTIALLY VERIFIED` | Compose, Dockerfiles and workflows are statically prepared; image build, container runtime and hosted execution are blocked.                              |

## 2. In-scope control evidence

### 2.1 Authentication, authorization and guard order

- Global guard order remains `RateLimitGuard` → `JwtAuthGuard` → `PermissionsGuard`. No route bypasses authorization except routes explicitly marked `@Public()`.
- `GET /api/v1/health` and `GET /api/v1/health/ready` are public by design. Readiness is `@SkipResponseWrap()` so orchestrators parse raw `.status === 'ok'`; a degraded dependency produces HTTP `503`.
- Password hashes are produced with `bcryptjs.hash(password, config.auth.bcryptRounds)`, whose production value is pinned to 12. Refresh/reset tokens are stored as SHA-256 hashes through `TokenService`.
- RBAC enforcement is unchanged; `@RequirePermissions()` metadata and project membership checks continue to run server-side.

### 2.2 Input validation and output shaping

- `createValidationPipe()` retains `whitelist: true`, `forbidNonWhitelisted: true` and `transform: true`.
- `DevelopmentMailQueryDto` validates the optional `email` filter with `IsEmail()` and `MaxLength(255)`; `DevelopmentMailResponseDto` defines the safe response shape.
- A global `SensitiveOutputInterceptor` removes obvious secret keys recursively while preserving issued tokens only for `AuthController.login` and `AuthController.refresh`. It is defense in depth, not class-transformer `@Exclude()`, and APV-02 remains pending.
- The development-mail endpoint is rate-limited to 5 requests per 60 seconds. No real SMTP credential is required or exposed.
- The global success envelope and normalized error filter remain in place. Only explicitly unwrapped binary/download and readiness responses bypass the wrapper.
- Attachment cleanup delay is read through validated configuration rather than an unvalidated direct cast.

### 2.3 Transport, headers and documentation exposure

- Helmet sets a strict production CSP (`scriptSrc`/`styleSrc` limited to `'self'`), `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` and production HSTS.
- CORS accepts only `config.corsOrigins`, allows the expected methods and `Content-Type`/`Authorization`/`x-request-id` headers, and exposes `x-request-id`.
- Swagger is not mounted in production. `openapi:generate` remains a local/build-time artifact and was verified locally to a temporary path with 52 paths, 85 schemas and no missing references.
- Frontend headers add `nosniff`, `no-referrer`, `DENY` and a restrictive `Permissions-Policy`. The BFF attaches bearer tokens server-side, forwards a validated browser request ID and returns that ID in error bodies and headers.
- Express `trust proxy` defaults to `false` and is set only from the validated `TRUSTED_PROXIES` allow-list. The static TLS checklist is not runtime TLS evidence.

### 2.4 Secret and configuration handling

- All secrets remain environment variables. `.dockerignore` excludes `.env` and `.env.*` except `.env.example`, plus build/test artifacts.
- Production validation rejects placeholder JWT/database secrets, requires SMTP host/from, forbids the development mail inbox, requires a non-placeholder `STORAGE_DOWNLOAD_TOKEN_SECRET`, validates complete S3 credentials when `STORAGE_DRIVER=s3`, and pins authentication policy values.
- Cache and queue Redis logical databases must differ. Environment validation errors contain property names and constraint text only, never values.
- `TRUSTED_PROXIES` is an optional comma-separated IP/CIDR allow-list with an empty default; no legacy boolean proxy flag remains. No secret value was added to `.env.example`.
- `shell` evidence records only `SET`/`UNSET_OR_EMPTY`; no secret value was printed.

### 2.5 Caching, queue and observability boundaries

- Cache keys remain under the existing `delflow:cache:` prefix; dashboard/profile TTLs are 60 seconds, permissions TTL is 300 seconds and search TTL is 30 seconds. Search keys include a user hash, preserving §18 per-user isolation alongside the §14 key family.
- `CacheService.deleteByPrefix()` uses cursor-based scanning for invalidation; permissions, profile, dashboard and search cache reads/writes degrade to fresh queries on Redis failure. Live Redis and cross-instance invalidation behavior remain unverified.
- Queue/cache logical DB separation is validated. Queue job headers receive correlation IDs with a stable fallback; queue metadata and failure text are redacted before logging.
- `DeadLetterService` writes redacted dead letters with colon-free stable IDs, supports safe listing and closes its queue. `WorkerMonitorService` probes all queues, logs failures and is idempotent. Live distributed DLQ behavior remains unavailable.
- `JsonLoggerService` emits parseable JSON for `error`, `warn`, `info`, `debug`, `verbose` and `fatal`; every message/metadata value passes through centralized value redaction, stacks are dropped and debug output is suppressed in production.
- The `expired-token-cleanup` cron is registered and its processor deletes only expired refresh/reset token rows in a transaction with count-only logging. Live scheduler execution was not performed.

## 3. Verification evidence present

- `docs/evidence/PHASE-5-BASELINE-INSPECTION.log` — frozen source/extract hashes, 887-file inventory and environment.
- `docs/evidence/PHASE-5-STATIC-GATES.log` — lint, typecheck, unit tests, build and formatting results.
- `docs/evidence/PHASE-5-COVERAGE.log` — 43 service files, enforced thresholds and final coverage numbers.
- `docs/evidence/PHASE-5-INTEGRATION-E2E.log` — backend E2E failure and Playwright static discovery.
- `docs/evidence/PHASE-5-PERFORMANCE.log` — parameterized SQL, pagination and cache static review.
- `docs/evidence/PHASE-5-DOCKER.log` — static Docker artifacts and runtime blockage.
- `docs/evidence/PHASE-5-CICD.log` — workflow parse check, fail-closed gates and local OpenAPI probe.
- `docs/evidence/PHASE-5-ENVIRONMENT.log` — capability and secret-presence record.
- `backend/test/phase5-hardening.spec.ts` and `backend/test/phase5-report-branches.spec.ts` — targeted hardening and branch regressions.
- `docs/PHASE-5-REMEDIATION-REPORT.md`, `docs/evidence/PHASE-5-REMEDIATION-MATRIX.csv`, `docs/evidence/PHASE-5-REMEDIATION-TEST-RESULTS.md`, `docs/PHASE-5-OUTSTANDING-ISSUES.md` and `docs/PHASE-5-OWNER-DECISIONS-REQUIRED.md` — post-audit remediation evidence.
- `backend/test/phase5-remediation.spec.ts`, `backend/test/phase5-static-config.spec.ts`, `frontend/tests/phase5-request-id.test.ts` and `frontend/tests/bff-health.test.ts` — new focused regressions.

This review did not intentionally change service state outside unit/mocked boundaries. No production resource was contacted, no existing database/Redis listener was used as a target, no destructive command was run and no secret value was printed.

## 4. Residual risk and final security position

- **Infrastructure:** real SMTP delivery, S3-compatible storage, Docker/Compose runtime, TLS/reverse proxy and hosted CI/CD verification remain `BLOCKED`. The static TLS checklist adds guidance only.
- **Performance:** p95 read/write evidence under normal load remains unavailable; `BLK-12` is open.
- **History:** `E:\DelFlow` is not a Git repository, so commit signing, review history and Conventional Commit verification cannot be established. No commit was created.
- **Inherited gates:** Phase 1–4 verdicts remain unchanged; `APV-01`, `APV-02`, `APV-03`, `CH-04`, `CH-05`, `SCH-02`, `DASH-03`, `BLK-24` and RPT-11 remain pending or qualified.
- **Architecture:** cross-instance invalidation and the imports queue remain inherited gaps. No Phase 6 architecture work was started.
- **Documentation/formatting:** inherited OpenAPI reference gaps and eight inherited formatting failures remain open; the additive scoped format gate is green but does not replace the red global gate.
- **Implementation posture:** Phase 5 implementation security controls are `PARTIALLY ACCEPTED` on available local/static evidence, with the partially verified rows above recorded explicitly. This label is not a security decision verdict and is not owner approval.
- **Security decision verdict:** overall release security acceptance is `BLOCKED` by inherited, owner-decision and external prerequisites. This is not a production-readiness claim.
