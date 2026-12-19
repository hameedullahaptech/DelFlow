# Phase 5 remediation test results

**Date:** 2026-11-30  
**Scope:** Final safe local gates executed after Phase 5 remediation source/test/config changes and documentation reconciliation. No service, database, Redis listener, container, migration, deployment or external provider was started or contacted for these results.  
**Command shell:** PowerShell on Windows; `pnpm.cmd` was used explicitly.

## 1. Final gate summary

| Command                                            | Exit code | Result                                                                                                   |
| -------------------------------------------------- | --------- | -------------------------------------------------------------------------------------------------------- |
| `pnpm.cmd typecheck`                               | `0`       | All workspace packages typechecked.                                                                      |
| `pnpm.cmd lint`                                    | `0`       | All workspace packages linted.                                                                           |
| `pnpm.cmd build`                                   | `0`       | Backend and frontend builds completed after the final documentation edits.                               |
| `pnpm.cmd format:check:phase5`                     | `0`       | Additive Phase 5 scope is formatted.                                                                     |
| `pnpm.cmd format:check`                            | `1`       | Repository-wide gate remains red on exactly eight inherited files; no ignore rule or reformat was added. |
| `pnpm.cmd -r test`                                 | `0`       | Backend 29 suites / 424 tests passed; frontend 23 suites / 82 tests passed.                              |
| `pnpm.cmd --filter @delflow/backend test:coverage` | `0`       | 29 suites / 424 tests passed; enforced service thresholds unchanged.                                     |

## 2. Unit test totals

### Backend

- Command: `pnpm.cmd -r test`
- Result: `Test Suites: 29 passed, 29 total`
- Result: `Tests: 424 passed, 424 total`
- Result: `Snapshots: 0 total`

### Frontend

- Command: `pnpm.cmd -r test`
- Result: `Test Suites: 23 passed, 23 total`
- Result: `Tests: 82 passed, 82 total`
- Result: `Snapshots: 0 total`

The increases from the pre-remediation evidence (backend 27/404, frontend 21/76) come from the new Phase 5 regression suites and added assertions in existing suites. No test was renamed from failed to passed, skipped to hide a failure, or relabeled as integration/runtime evidence.

## 3. Targeted regression suites executed during remediation

| Command                                                                                                                    | Exit code | Coverage                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm.cmd --filter @delflow/backend exec jest --runInBand test/phase5-remediation.spec.ts`                                 | `0`       | Central log redaction, sensitive-output sanitizer, bcrypt constant, permission/profile cache, atomic rate counter, expired-token cleanup. |
| `pnpm.cmd --filter @delflow/backend exec jest --runInBand test/phase5-static-config.spec.ts`                               | `0`       | Trusted-proxy allow-list, .env example, static TLS checklist non-claims.                                                                  |
| `pnpm.cmd --filter @delflow/backend exec jest --runInBand test/phase3-queue-audit.spec.ts test/phase5-remediation.spec.ts` | `0`       | Queue failure redaction and DLQ id fallback plus all new remediation tests.                                                               |
| `pnpm.cmd --filter @delflow/frontend exec jest --runInBand tests/phase5-request-id.test.ts`                                | `0`       | Request-ID validation, forwarding, malformed-ID replacement and BFF error continuity.                                                     |
| `pnpm.cmd --filter @delflow/frontend exec jest --runInBand tests/bff-health.test.ts`                                       | `0`       | BFF health proxy request-ID/503 behavior and required queue schema check.                                                                 |

## 4. Coverage

Final backend coverage command:

`pnpm.cmd --filter @delflow/backend test:coverage`

Result:

- `Test Suites: 29 passed, 29 total`
- `Tests: 424 passed, 424 total`
- Aggregate: `96.55%` statements, `88.85%` branches, `96.4%` functions, `96.83%` lines.
- `43` discovered `src/**/*.service.ts` files remain subject to dynamically assigned `80/80/80/80` thresholds.
- Observed service minima in the final coverage artifact: statements `87.5`, branches `80`, functions `83.33`, lines `86.36`.
- No service threshold was lowered, excluded or relaxed.

Disclosed limitation: aggregate coverage includes two non-service files. `backend/src/modules/search/postgres-search.provider.ts` has low coverage but is outside the service-threshold rule; service coverage does not validate raw SQL behavior or live database execution.

## 5. Formatting

### Additive scoped gate

`pnpm.cmd format:check:phase5` returned `0` after formatting only files inside the Phase 5 scope. The script was added to `package.json` without changing `format:check`.

### Repository-wide gate

`pnpm.cmd format:check` returned `1`. The final output identifies exactly eight inherited files:

1. `docs/evidence/PHASE-1-2-REMEDIATION-AUDIT-ADVISORY-INDEX-20261129.json`
2. `docs/evidence/PHASE-1-2-REMEDIATION-AUDIT-BASELINE-20261129.json`
3. `docs/evidence/PHASE-1-2-REMEDIATION-AUDIT-FINAL-20261129.json`
4. `docs/evidence/PHASE-1-2-REMEDIATION-FINAL-PRODUCTION-AUDIT-20261129.json`
5. `docs/evidence/PHASE-1-2-REMEDIATION-FINAL-PRODUCTION-AUDIT-AFTER-WORKER-FIX-20261129.json`
6. `docs/PHASE-3-ACCEPTANCE-REPORT.md`
7. `docs/PHASE-3-REQUIREMENTS-TRACEABILITY.md`
8. `docs/PHASE-3-SECURITY-REVIEW.md`

These files are historical Phase 1–3 records. They were not reformatted, ignored or rewritten. The red gate remains release-relevant and is not hidden by the additive scoped step in `.github/workflows/ci.yml`.

## 6. Tests not executed or not counted as passing

| Activity                                 | Status                         | Reason                                                                                                                   |
| ---------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Backend E2E                              | Not rerun; prior result failed | Earlier run failed at `PrismaClientInitializationError` with invalid `test` database credentials. No success is claimed. |
| Playwright E2E                           | Discovery only                 | 44 tests in 4 files were previously discovered; zero executed because no authorized running stack was available.         |
| Docker/Compose config, build and startup | `BLOCKED — ENVIRONMENT`        | Docker and Compose CLIs unavailable.                                                                                     |
| Live Redis/cache/worker/DLQ              | Not executed                   | No authorized Redis or worker runtime.                                                                                   |
| Real SMTP/S3/GitHub                      | Not executed                   | Credential names checked as `UNSET_OR_EMPTY`; no external resource contacted.                                            |
| Hosted CI/CD                             | Not executed                   | No Git repository, `GITHUB_TOKEN` or protected environment.                                                              |
| p95 load measurement                     | Not executed                   | No authorized load target or generator.                                                                                  |
| Production TLS/monitoring                | Not executed                   | Static checklist only.                                                                                                   |

## 7. Interpretation

Passing local unit, static, typecheck, lint and scoped-format gates support only the implementation-level remediation record. They do not close inherited blockers, prove runtime behavior, establish production readiness, record owner approval or start Phase 6.
