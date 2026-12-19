# DelFlow Phase 5 implementation plan — hardening

**Plan date:** 2026-11-29  
**Authorization:** Phase 5 hardening implementation is authorized to start. Production deployment, destructive operations, external credentials and irreversible infrastructure changes are not authorized.  
**Baseline evidence:** `docs/evidence/PHASE-5-BASELINE-INSPECTION.log` (887 pre-implementation files, frozen SHA-256 inventory).  
**Source of truth:** original `DelFlowSSD.docx.pdf` SHA-256 `976C270A7D6F5308D1E770980F6BB18BE0195B208400D5FABE417A7C36B04C7E`, with decoded extracts recorded in the baseline log.  
**Preservation rule:** historical Phase 1–4 verdicts, the canonical 36-row matrix and the three owner-planning documents remain unchanged.

## 1. Mandatory scope

The implemented Phase 5 scope is exactly the original SRS Section 12 scope:

1. **Performance optimization** — query review, caching and load testing.
2. **Testing** — raise `*.service.ts` coverage toward the Section 3.8 target of at least 80%.
3. **Deployment preparation** — Docker production images, CI/CD pipeline and monitoring.

Supporting verification is limited to the mandatory Section 3.1–3.9 requirements already stated by the owner: security, performance, scalability, caching, error handling, logging/observability, maintainability, testing and deployment. No SRS Section 22 or 23 roadmap item is invented; if complete section text is unavailable, the limitation is recorded in `docs/PHASE-5-REQUIREMENTS-TRACEABILITY.md`.

## 2. Frozen starting position

- Workspace pre-implementation file count: 887, excluding `node_modules`, `.git`, `.next`, `dist` and `coverage`.
- `E:\DelFlow` is not a Git repository; no commit, push, branch or history operation is permitted.
- Docker CLI/Compose unavailable: runtime Compose/image verification is `BLOCKED — ENVIRONMENT`; safe static artifacts may still be created.
- Port `5432` is listening with PID 6028 but its identity is not established; it is not contacted.
- Redis ports are not listening; no Redis service is started by this plan unless a dedicated disposable instance can be created without touching existing services.
- All `SMTP_*` and `S3_*` names are `UNSET_OR_EMPTY`; no real provider verification is claimed.
- `GITHUB_TOKEN` is `UNSET_OR_EMPTY`; hosted workflow execution and deployment cannot be verified.
- The inherited combined E2E harness failure, missing real provider evidence, missing TLS/repository evidence and archived OpenAPI gaps remain inherited blockers.

## 3. Execution sequence

| Step | Workstream                            | Safe implementation boundary                                                                                                                                                    | Primary evidence                                         |
| ---- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 1    | Baseline and plan                     | Freeze inventory, hashes, environment and historical records.                                                                                                                   | `PHASE-5-BASELINE-INSPECTION.log`                        |
| 2    | Security and production configuration | Harden existing headers, CORS, validation, RBAC, error handling, secret naming and dependency posture without contract changes. Add regression tests.                           | `PHASE-5-STATIC-GATES.log`, `PHASE-5-SECURITY-REVIEW.md` |
| 3    | Database and API performance          | Inspect Prisma query patterns and indexes; make only evidence-backed minimal corrections with forward-only migrations if truly required.                                        | `PHASE-5-PERFORMANCE.log`, `PHASE-5-COVERAGE.log`        |
| 4    | Redis and caching                     | Preserve existing cache architecture; add isolation/TTL/invalidation/failure tests and minimal fixes.                                                                           | `PHASE-5-INTEGRATION-E2E.log`                            |
| 5    | Queue and worker reliability          | Verify retry/backoff/DLQ/correlation/redaction/graceful shutdown without claiming distributed execution from mocks.                                                             | `PHASE-5-INTEGRATION-E2E.log`                            |
| 6    | Observability and monitoring          | Strengthen structured logs, request IDs, health/readiness and safe worker/queue visibility; no external provider claim without connection evidence.                             | `PHASE-5-OPERATIONS-RUNBOOK.md`                          |
| 7    | Testing and coverage                  | Capture baseline, add service/integration/E2E tests, do not weaken thresholds.                                                                                                  | `PHASE-5-COVERAGE.log`, `PHASE-5-INTEGRATION-E2E.log`    |
| 8    | Docker and deployment artifacts       | Validate existing Compose config; add/improve multi-stage images, health checks, non-root users and `.dockerignore`; mark runtime builds blocked if Docker remains unavailable. | `PHASE-5-DOCKER.log`                                     |
| 9    | CI/CD                                 | Add valid workflows for install → lint → typecheck → test → build → safe schema/OpenAPI validation; production behind manual approval; document unverified hosted execution.    | `PHASE-5-CICD.log`                                       |
| 10   | Final verification                    | Re-run available gates, reconcile every Phase 5 requirement and inherited blocker, report implementation/release separately.                                                    | `PHASE-5-ACCEPTANCE-REPORT.md`                           |

## 4. Workstream controls

### Workstream A — security and production configuration

- Verify bcrypt cost factor 12, SHA-256 token hashing, Helmet, CORS allow-list, DTO validation, output shaping, auth/global rate limiting, global `PermissionsGuard`, parameterized SQL, env-only secrets, `.env.example`/`.env` ignore posture and production dependency audit.
- Do not silently change owner-approved API contracts or security interpretations. Any contract-affecting change is out of scope without owner approval.
- Security dependency upgrades require a stated reason, breaking-change review, code adaptation, tests and before/after audit. Blind upgrades are prohibited.

### Workstream B — database and API performance

- Inspect slow Prisma patterns, N+1 risks, missing/redundant indexes, pagination limits, unbounded queries, repeated calculations, connection handling and transaction boundaries.
- Capture baseline where possible before changing anything. Measure after each minimal correction.
- Any schema change must be forward-only; applied migrations are never edited; no database is reset, dropped or truncated.

### Workstream C — Redis and caching

- Preserve existing cache architecture and documented key contracts; no duplicate cache system.
- Add/verify cache hit, miss, expiry, invalidation after writes, per-user isolation, Redis-unavailable behavior and concurrent-request behavior where the disposable environment permits.
- Verify queue/cache logical separation and worker compatibility.

### Workstream D — queue and worker reliability

- Verify BullMQ attempts, exponential backoff, concurrency, idempotency, correlation IDs, DLQ, redacted metadata, failure logging and graceful shutdown.
- Separate API/worker process evidence is required before claiming distributed verification.

### Workstream E — observability and monitoring

- Verify structured JSON logs, `x-request-id` propagation through guards/interceptors/queue jobs, safe log levels, health/readiness, dependency visibility and queue failure visibility.
- Never log passwords, access/refresh tokens, API keys, SMTP/S3 credentials or sensitive payloads.
- External monitoring is recorded as blocked unless an actual connection is configured and verified.

### Workstream F — testing and coverage

- Capture service coverage baseline first; report per `*.service.ts` file, not only aggregate.
- Add missing service, controller-integration and critical Playwright tests without weakening existing thresholds.
- Critical journeys: login, create project, create task, add comment; retain all Phase 4 browser journeys.

### Workstream G — Docker and production images

- Inspect before editing Compose; preserve current developer-safe configuration.
- Implement/improve local PostgreSQL, Redis, API, web and Adminer/pgAdmin services with health checks, readiness dependencies, persistent volumes and safe defaults.
- Multi-stage production images must use minimal runtime images, non-root user where practical, production dependencies only, health checks, correct startup/signal handling, no embedded secrets and appropriate `.dockerignore`.
- If Docker stays unavailable, complete static work and mark image/runtime verification `BLOCKED — ENVIRONMENT`.

### Workstream H — CI/CD

- Workflows must match the actual package manager and repository structure.
- PR gate: reproducible install → lint → typecheck → test → build → safe Prisma validation → OpenAPI validation.
- Staging deploy only when repository/deployment infrastructure and credentials exist; production requires manual approval/environment protection.
- No Git initialization, push or hosted-run claim without separate authorization.

## 5. Inherited blocker handling

Phase 5 artifacts are candidate evidence only. Exact canonical IDs may be referenced; no duplicate IDs are created.

- Docker files do not close `BLK-10`; a hosted workflow YAML does not prove hosted CI passed.
- TLS config alone does not close `BLK-11`; p95 instrumentation alone does not close `BLK-12`.
- Mock SMTP/S3 does not close `BLK-13`, `BLK-14`, `CH-05` or RPT-11.
- Unit/in-process queue tests do not close distributed-worker qualifications.
- New OpenAPI export does not automatically close `OAS-ARCHIVE-01` or `BLK-04` history.
- Phase 3 qualifications `CH-04`, `CH-05`, `SCH-02`, `DASH-03` and umbrella `BLK-24` remain `PARTIALLY VERIFIED` without Phase 3 owner acceptance.
- Historical verdicts remain: Phase 1 `Partially accepted`/`BLOCKED`, Phase 2 `Accepted on disposable local stack, subject to inherited qualifications`/`BLOCKED`, Phase 3 `Accepted on disposable local stack with partially verified qualifications`/`BLOCKED`, Phase 4 `PARTIALLY ACCEPTED`/`BLOCKED` (decision date 2026-11-29).

## 6. Stop conditions

- Stop before production deployment, DNS changes, production secret changes, destructive migrations, resource deletion, public release, Git commit/push or external-provider provisioning.
- Continue safe independent workstreams when one workstream is blocked.
- Do not silently skip a failed gate; record it in the relevant evidence file and final report.
- Do not claim full implementation acceptance when required runtime, performance, deployment or security evidence is absent.
- The final report must give implementation and release verdicts separately and confirm that no historical verdict was upgraded.
