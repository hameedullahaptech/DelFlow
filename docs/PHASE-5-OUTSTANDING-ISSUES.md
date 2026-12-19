# Phase 5 outstanding issues after remediation

**Date:** 2026-11-30  
**Scope:** Phase 5 remediation reconciliation only. This record preserves inherited Phase 1–4 verdicts and canonical blockers unchanged.  
**Verdict posture:** Implementation `PARTIALLY ACCEPTED` on local/static evidence; overall release `BLOCKED`; owner decision `NOT RECORDED`.

## 1. Owner decisions still pending

| Item            | Preserved status           | Current position                                                                                                                                        |
| --------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| APV-01 / BLK-22 | `PENDING — OWNER DECISION` | Raw login response envelope remains undecided. No response shape was selected or approved.                                                              |
| APV-02 / BLK-17 | `PENDING — OWNER DECISION` | Literal `@Exclude()` output shaping remains undecided. The new manual sanitizer is defense in depth only and is not a class-transformer implementation. |
| APV-03 / BLK-18 | `PENDING — OWNER DECISION` | `@nestjs/throttler` versus custom Redis guard remains undecided. The custom guard was hardened locally but the mechanism decision is open.              |
| BLK-23          | `PENDING — OWNER DECISION` | No owner decision was inferred.                                                                                                                         |

See `docs/PHASE-5-OWNER-DECISIONS-REQUIRED.md`.

## 2. Inherited runtime, performance and infrastructure blockers

| Item                                   | Status                          | Why it remains open                                                                                   |
| -------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------- |
| BLK-10                                 | `BLOCKED — ENVIRONMENT`         | No Docker/Compose CLI, image build, container startup or authorized runtime environment.              |
| BLK-11                                 | `BLOCKED — ENVIRONMENT`         | No TLS terminator, certificate, redirect or reverse-proxy evidence. The new checklist is static only. |
| BLK-12                                 | `BLOCKED — ENVIRONMENT`         | p95 read `<200ms` and write `<400ms` targets were not measured.                                       |
| BLK-13 / BLK-14 / RPT-11               | `BLOCKED — EXTERNAL DEPENDENCY` | Real SMTP, S3-compatible storage and related provider behavior were not verified.                     |
| BLK-15                                 | `BLOCKED — ENVIRONMENT`         | No hosted GitHub Actions execution, protected environment or deployment target.                       |
| E2E-COMBINED-01 (derived)              | Preserved                       | Backend E2E previously failed at database initialization; no success is claimed.                      |
| INFRA-DB-01 / INFRA-REDIS-01 (derived) | Preserved                       | No authorized disposable database/Redis runtime was available.                                        |

## 3. Architecture gaps deliberately left as inherited scope

| Gap                                       | Position                                                                                                                                            |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cross-instance cache invalidation         | The event bus remains in-process. No Redis pub/sub claim is made; horizontal-scale stale-cache risk remains.                                        |
| Imports queue                             | Still a name-only queue with no processor or enqueue wiring. This is an SRS gap outside the Phase 5 authorization and is recorded, not implemented. |
| Search cache invalidation                 | Existing comment-edit invalidation qualification remains; broad prefix invalidation and short TTL are not runtime proof.                            |
| Pagination deviations                     | Several endpoints retain default/max values that differ from the SRS default 20/max 100; no unrequested endpoint redesign was performed.            |
| Index completeness                        | Existing indexes are preserved; no EXPLAIN ANALYZE evidence and no schema change were added.                                                        |
| Production-only Docker image minimization | Full workspace `node_modules` is still copied; no minimal-image claim is made.                                                                      |
| Workflow permissions/dispatch             | Existing workflow permissions and non-main dispatch behavior were left unchanged as out-of-scope low-severity hardening.                            |

## 4. Repository and provenance limits

- `E:\DelFlow` is not a Git repository. Provenance is hash-based only; there is no commit, branch, push, pull request, review or signing evidence.
- Repository-wide `format:check` remains red on exactly eight inherited files. Those files were not reformatted or ignored.
- The additive `format:check:phase5` gate is green and does not replace or weaken the global gate.
- Local gate execution used the installed Node runtime, while CI/Docker target Node 22 / `>=20`; this remains an environmental difference, not a runtime compatibility proof.

## 5. Testing and verification not performed

- Backend E2E was not rerun during remediation; the earlier failure with invalid `test` database credentials remains preserved.
- Playwright remains discovery-only: 44 tests in 4 files were found previously; zero were executed.
- Docker Compose configuration, image build and container startup were not executed because Docker/Compose CLIs are unavailable.
- Live Redis, worker, DLQ, cache expiry, cross-instance invalidation and concurrency behavior were not exercised.
- Real SMTP, S3 and GitHub integrations were not contacted; checked credential names were `UNSET_OR_EMPTY`.
- No external monitoring provider, alert route, TLS handshake or production-like load generator was configured.
- No production deployment, migration, DNS change, production secret/data change or irreversible action was performed.

## 6. Documentation claims deliberately not upgraded

- `P5-SEC-05` was corrected from `VERIFIED` to `PARTIALLY VERIFIED`; literal APV-02 compliance is still pending.
- `P5-SEC-06` now names the custom Redis-backed guard and retains APV-03/BLK-18; no `@nestjs/throttler` dependency was added.
- The security review's decision vocabulary was clarified without changing the `BLOCKED` release security verdict.
- No canonical blocker status was renamed, closed, downgraded or upgraded.

## 7. Effect on verdicts

None of the remediated local findings changes the independent release verdict. Overall release remains `BLOCKED` by the items above. Implementation remains `PARTIALLY ACCEPTED` only on the available local/static evidence. No owner decision is recorded.
