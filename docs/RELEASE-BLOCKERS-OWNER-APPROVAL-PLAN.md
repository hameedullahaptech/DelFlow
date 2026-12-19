# DelFlow release blockers — owner approval plan

**Plan date:** 2026-11-29  
**Nature:** dependency-aware planning only. No remediation package is authorized, started or executed by this document.  
**Canonical row source:** `docs/PHASE-1-3-RELEASE-READINESS-MATRIX.md` (36 rows / 35 distinct underlying items).  
**Companion deliverables:** `docs/RELEASE-BLOCKERS-DEPENDENCY-GRAPH.md`; `docs/RELEASE-BLOCKERS-PACKAGE-TRACEABILITY.md`.  
**Release position:** unchanged — `BLOCKED`. This is not a production-readiness claim.

## 1. Planning boundary and preservation

This plan consumes the existing records without changing them. It does not implement, fix, close, downgrade, reclassify, waive or execute any blocker. It does not edit the canonical matrix, the delivered 13-item report, any historical report, audit, evidence file, source, test, migration, dependency manifest, service, environment or Git state. Phase 5 remains `NOT STARTED` and `NOT AUTHORIZED`.

The governance baseline is preserved exactly:

| Phase   | Implementation status                                                       | Release status |
| ------- | --------------------------------------------------------------------------- | -------------- |
| Phase 1 | `Partially accepted`                                                        | `BLOCKED`      |
| Phase 2 | `Accepted on disposable local stack, subject to inherited qualifications`   | `BLOCKED`      |
| Phase 3 | `Accepted on disposable local stack with partially verified qualifications` | `BLOCKED`      |
| Phase 4 | `PARTIALLY ACCEPTED`                                                        | `BLOCKED`      |
| Phase 5 | `NOT AUTHORIZED`                                                            | `NOT STARTED`  |

Phase 4 owner-decision date: **2026-11-29**. The preserved Phase 4 closure record (`docs/evidence/PHASE-4-OWNER-DECISION-20261129.md`) records:

- Phase 4 implementation after remediation: `PARTIALLY ACCEPTED`, not fully accepted.
- Phase 4 release: `BLOCKED`.
- Phase 5 authorization: `NOT AUTHORIZED`; Phase 5 remains `NOT STARTED`.
- Closed remediation findings: whitespace-only search `q`, Settings System tab visibility/RBAC alignment, twelve previously unasserted browser journeys, and focused RPT-06/RPT-10 separate-worker verification.
- Supporting gates: root lint/typecheck/build/tests `EXIT=0`; backend coverage 25 suites / 381 tests `EXIT=0`; Prisma validate/generate/migrate-status `EXIT=0` on both disposable databases; Phase 4 OpenAPI 51 paths with zero missing references; formatting `EXIT=1` only for the eight inherited out-of-scope files.
- Explicitly preserved qualifications: RPT-11 external S3/SMTP dependency; inherited Phase 1 audit `NOT ACCEPTED — BLOCKED`; Phase 2 overall SRS `PARTIALLY ACCEPTED`; Phase 3 `CH-04`, `CH-05`, `SCH-02`, `DASH-03` `PARTIALLY VERIFIED`; combined E2E harness failure; eight formatting failures; archived Phase 1–3 OpenAPI gaps; absent Docker/Compose, TLS/reverse proxy, real SMTP/S3, Git history and production database/Redis runtime.
- Preserved closure wording: the implementation is `PARTIALLY ACCEPTED`, not fully accepted; the decision follows closure of the two confirmed audit defects and passage of all 20 audit browser journeys, while documented qualifications and external/inherited blockers remain. `docs/PHASE-4-ACCEPTANCE-REPORT.md` adds that the owner decision closes Phase 4 remediation on the current state without rewriting the pre-remediation implementation verdict or modifying the independent audit report.

Authoritative SRS hashes remain those recorded by the prior assessment: PDF `976C270A7D6F5308D1E770980F6BB18BE0195B208400D5FABE417A7C36B04C7E`; direct extract `C4C49742A7F31D4F4E69E903EC2189F87BB6FE40F6F2F42E55AE554378AC52C7`; Phase 4 focused extract `615736F9D6E2979667E46E0DF5DE5528AB82D0BCCA71B7CA5CA608EC6A8006BF`. These hashes are copied from the existing records and were not recomputed for a new acceptance decision.

## 2. Source reconciliation

Inspected source records include:

- `docs/PHASE-1-3-INHERITED-BLOCKERS-ASSESSMENT.md`
- `docs/PHASE-1-3-RELEASE-READINESS-MATRIX.md`
- `docs/PHASE-1-3-REMEDIATION-ROADMAP.md`
- `docs/evidence/PHASE-1-3-INHERITED-BLOCKERS-INSPECTION.log`
- `docs/PHASE-1-INDEPENDENT-AUDIT-REPORT.md`, `docs/PHASE-1-ACCEPTANCE-REPORT.md`, `docs/PHASE-1-2-FINAL-ACCEPTANCE.md`, `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md`
- `docs/PHASE-2-ACCEPTANCE-REPORT.md`, `docs/PHASE-2-SECURITY-REVIEW.md`
- `docs/PHASE-3-ACCEPTANCE-REPORT.md`, `docs/PHASE-3-REQUIREMENTS-TRACEABILITY.md`, `docs/PHASE-3-SECURITY-REVIEW.md`
- `docs/PHASE-4-ACCEPTANCE-REPORT.md`, `docs/PHASE-4-REMEDIATION-REPORT.md`, `docs/PHASE-4-REMEDIATION-TRACEABILITY.md`, `docs/PHASE-4-REMEDIATION-SECURITY-REVIEW.md`
- `docs/evidence/PHASE-4-OWNER-DECISION-20261129.md`, `docs/evidence/PHASE-4-BACKEND-E2E-ALL-SILENT-20261129.log`, `docs/evidence/PHASE-4-OPENAPI-GATE-20261129.log` and cited Phase 1/2/3/4 evidence files.

Artifact-availability statement:

- The previously delivered **13-item final report** was delivered in conversation. No standalone file matching `*13-item*`, and no separate final-report file containing that report, was found in the workspace. Its contents are not reconstructed or cited as a repository artifact here.
- No repository file named or containing `RECONCILIATION`/`reconciliation` was found under `docs/`. The late Phase 3 reconciliation previously described in the conversation was already reconciled against the canonical rows and required no matrix change; no missing file content is invented here.
- The only filename containing `13` found under `docs/` was `docs/evidence/13-cleanup.log`; it is not a 13-item final report.
- The BLK-16 source register cites `docs/evidence/PHASE-1-2-DEPENDENCY-SECURITY-REVIEW.md`, which is absent. The actual document is `docs/PHASE-1-2-DEPENDENCY-SECURITY-REVIEW.md`, which exists and is the path used by the canonical matrix. This mismatch is recorded without changing either historical source.
- `docs/PHASE-1-ACCEPTANCE.md` and `docs/PHASE-1-TEST-REPORT.md` remain absent; `docs/PHASE-1-ACCEPTANCE-REPORT.md` exists but is a different filename.

Planning-time environment observations, copied from the read-only inspection record and not re-probed for acceptance:

- `DOCKER=UNAVAILABLE`; no Docker/Compose runtime gate is claimed.
- Port `5432` was `LISTEN pid=6028` and was left untouched; ports `55436`, `6381`, `6379`, `3000` and `4000` were `NOT_LISTENING`.
- All `SMTP_*` and `S3_*` configuration names were `UNSET_OR_EMPTY`; no value was printed.
- `git rev-parse --is-inside-work-tree` returned `fatal: not a git repository (or any of the parent directories): .git`; no Git operation was performed.
- The latest combined backend E2E evidence records `2 failed, 3 passed, 5 total` suites and `15 failed, 23 passed, 38 total` tests, caused by PostgreSQL error `23001` on `projects_owner_id_fkey` during `prisma.user.deleteMany()` cleanup.
- Archived `phase-1-openapi.json`, `phase-2-openapi.json` and `phase-3-openapi.json` each have nine unresolved refs; `phase-4-openapi.json` has `MISSING_REFS=0` and `PATHS=51`.
- Repository-wide Prettier check failed on exactly eight inherited, out-of-scope files: five raw audit JSON evidence files and `docs/PHASE-3-ACCEPTANCE-REPORT.md`, `docs/PHASE-3-REQUIREMENTS-TRACEABILITY.md`, `docs/PHASE-3-SECURITY-REVIEW.md`. None was modified for this plan.

## 3. Smallest dependency-aware package set

The package set below is deliberately minimal: decisions are separated from implementation; local work is separated from environment/provider provisioning; consolidated gates are separated from individual closures; independent re-audit and owner release decision come last. Package labels are planning labels only and do not create canonical blocker IDs.

| Package | Name and minimum scope                                                                                                                                                                                                                                            | Prerequisite                                                                                                                                             | Owner approval                                                                  | Exit gate                                                                                                                                                    |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A       | Owner decisions and contract interpretations only. Record exact, dated decisions for APV-01/02/03/07/08/09/10/11/12/14/15, documentation findings, archived-contract scope, Phase 3 interpretations and Phase 3 closure standards. No code or environment change. | Owner availability.                                                                                                                                      | Yes — this package is the decision.                                             | Every listed item has an explicit decision; silence is not approval; historical verdicts remain unchanged.                                                   |
| B       | Phase 1 decision-dependent implementation/documentation closure: literal-versus-equivalent output shaping, throttling and login response path; `DOC-01`/`F-01`, `DOC-02`/`F-03`, `DOC-03`; affected Phase 1 gates.                                                | Package A; local disposable runtime only if implementation is chosen.                                                                                    | Yes for decision path; no separate approval for an already-recorded decision.   | Chosen path independently verified; no regression in RBAC, token handling, CSRF, audit correlation, dependency posture or generated contract.                |
| C       | Combined E2E harness reset ordering and Phase 2 regression verification.                                                                                                                                                                                          | Disposable PostgreSQL/Redis runtime; no real SMTP/S3 needed.                                                                                             | No for local verification; yes for any verdict change.                          | Full combined backend E2E exits 0 without weakening assertions; previously closed Phase 2 findings remain closed.                                            |
| D       | Phase 3 qualification closure/exclusion: `CH-04`, `CH-05`, `SCH-02`, `DASH-03`, umbrella `BLK-24`.                                                                                                                                                                | Package A interpretations; local worker/Redis for local semantics; Packages E/F for production-like queue and real-SMTP paths; Phase 3 owner acceptance. | Yes — Phase 3 and release owner.                                                | Each qualification is individually closed or explicitly excluded; `BLK-24` changes only after its components are resolved.                                   |
| E       | Runtime, repository and performance readiness: Docker/Compose, production database status, Redis separation/worker connectivity, TLS/reverse proxy, p95 measurement and Git repository policy evidence.                                                           | Docker-capable/production-like host; approved load plan; release/DevOps/DBA access.                                                                      | Yes for access, provisioning and any explicit acceptance of local-only posture. | Recorded production-like evidence or explicit owner acceptance; pre-existing `5432` listener untouched unless explicitly authorized.                         |
| F       | Real SMTP and S3-compatible provider readiness, including the real SMTP failure-to-DLQ path and controlled provider side effects.                                                                                                                                 | Real provider configuration/credentials; Package A acceptance decisions; preferably Package E runtime.                                                   | Yes — provider provisioning and residual risk acceptance.                       | Real provider send/failure and storage CRUD/signed-URL evidence; no secret value disclosed; development inbox/disk evidence not presented as provider proof. |
| G       | Consolidated artifact and gate verification: full E2E rerun, archived OpenAPI repair/waiver, inherited formatting repair/waiver, affected root gates.                                                                                                             | Package A waiver decisions; B/C/D closures; E/F evidence where applicable; explicit authorization before formatting historical files.                    | Yes for waivers, Phase 3 formatting and any verdict implication.                | No red gate remains unless explicitly waived; historical reports and raw JSON remain byte-for-byte preserved unless their owner authorized formatting.       |
| H       | Independent re-audit, regression baseline over closed rows and final release decision.                                                                                                                                                                            | Complete A–G evidence.                                                                                                                                   | Yes — final release decision.                                                   | New independent audit; every finding closed, accepted or excluded; release remains `BLOCKED` until the owner records otherwise.                              |

Sequence: **A first**; then B, C, D-local, E and F may proceed in parallel only where their own prerequisites are satisfied; D's real-SMTP portions wait for F; G runs after individual closures; H runs last. No package in this table is approved by this document.

## 4. Owner-facing decision sheet

The owner is asked to record explicit decisions below in a new dated record. Nothing in this plan supplies a decision. If no decision is recorded, the current status, priority and phase verdicts remain unchanged.

| Owner item        | Canonical rows affected                                | Decision required                                  | Options/closure standard                                                                                                                                                                                        | If no decision                               |
| ----------------- | ------------------------------------------------------ | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `APV-01`          | `BLK-22`                                               | Raw §6.1 login response versus consistent envelope | Accept the consistent `{statusCode,data,requestId,timestamp}` envelope, or require raw login shape plus contract/test/BFF updates.                                                                              | `BLK-22` remains `PENDING — OWNER DECISION`. |
| `APV-02`          | `BLK-17`                                               | Literal output-shaping mechanism                   | Accept safe Prisma `select` allow-lists/DTOs as equivalent, or require literal `@Exclude()` plus retest.                                                                                                        | `BLK-17` remains pending.                    |
| `APV-03`          | `BLK-18`                                               | Literal throttling mechanism                       | Accept Redis-backed fail-closed `RateLimitGuard`, or require `@nestjs/throttler` backed by Redis plus retest.                                                                                                   | `BLK-18` remains pending.                    |
| `APV-07`          | `BLK-10`                                               | Docker/Compose posture                             | Provide Compose/image runtime evidence, or explicitly accept document-only posture.                                                                                                                             | Release remains blocked.                     |
| `APV-08`          | `BLK-11`                                               | TLS/reverse-proxy posture                          | Provide ingress/TLS redirect/certificate evidence, or explicitly accept local-only posture.                                                                                                                     | Release remains blocked.                     |
| `APV-09`          | `BLK-12`                                               | p95 posture                                        | Provide approved load-test raw results, or explicitly accept unverified target.                                                                                                                                 | Release remains blocked.                     |
| `APV-10`          | `BLK-13`                                               | SMTP posture                                       | Configure real SMTP and verify send/bounce/timeout, or explicitly accept development-inbox-only posture.                                                                                                        | Release remains blocked.                     |
| `APV-11`          | `BLK-14`                                               | S3 posture                                         | Configure real S3-compatible provider and verify CRUD/signed URL, or explicitly accept local-driver-only posture.                                                                                               | Release remains blocked.                     |
| `APV-12`          | `BLK-15`                                               | Repository history/policy                          | Provide repository history, PR/review, branch/commit policy and signing evidence, or explicitly accept absent history for this delivery.                                                                        | Release remains blocked.                     |
| `APV-14`          | `BLK-23`                                               | Formatting gate                                    | Authorize formatting the eight inherited files, or grant a documented waiver.                                                                                                                                   | Repo-wide gate remains red.                  |
| `APV-15`          | `BLK-24`, `CH-04`, `CH-05`, `SCH-02`, `DASH-03`        | Phase 3 release scope                              | Close each qualification with evidence, explicitly exclude Phase 3, or retain the combined block.                                                                                                               | Phase 3 release remains blocked.             |
| `DOC-01` / `F-01` | `DOC-01 / F-01`, `DOC-03`, `REL-P1-AUDIT-01 (derived)` | Historical SRS documentation FAIL                  | Confirm closure using the hash-verified SRS mapping, or retain the FAIL visibly; do not invent a Phase 1 requirement.                                                                                           | Finding remains `PARTIALLY VERIFIED`.        |
| `DOC-02` / `F-03` | `DOC-02 / F-03`                                        | Named documents versus equivalence                 | Create `docs/PHASE-1-ACCEPTANCE.md` and `docs/PHASE-1-TEST-REPORT.md`, or approve an explicit equivalence mapping to `docs/PHASE-1-ACCEPTANCE-REPORT.md`.                                                       | Finding remains `OPEN — DOCUMENTATION`.      |
| `DOC-03`          | `DOC-03`                                               | Documentation re-check                             | Close after `DOC-01/F-01` closure and independent re-check, or retain the historical FAIL visibly.                                                                                                              | Finding remains `PARTIALLY VERIFIED`.        |
| `REL-P1-AUDIT-01` | `REL-P1-AUDIT-01 (derived)`                            | Independent re-audit and verdict                   | Require re-audit closure before any new release verdict, or retain the inherited block.                                                                                                                         | Historical audit verdict stands.             |
| `OAS-ARCHIVE-01`  | `OAS-ARCHIVE-01 (derived)`                             | Archived contract artifacts                        | Regenerate/replace the three archived snapshots with zero missing refs, or record a scope/waiver decision.                                                                                                      | Finding remains `OPEN — DOCUMENTATION`.      |
| `SCH-02`          | `SCH-02`, `BLK-24`                                     | Daily digest semantics                             | Require SRS §13.7 per-user open/overdue digest with timezone-aware boundaries, or approve the documented interpretation.                                                                                        | Finding remains `PARTIALLY VERIFIED`.        |
| `DASH-03`         | `DASH-03`, `BLK-24`                                    | Recent-project ordering                            | Require independently verified activity ordering, or approve the documented interpretation.                                                                                                                     | Finding remains `PARTIALLY VERIFIED`.        |
| `CH-04`           | `CH-04`, `BLK-24`                                      | DLQ closure standard                               | Require named DLQ transport, real failure-to-DLQ behavior including real SMTP failure where applicable, redaction, admin gate, replay and Phase 3 owner acceptance. Phase 4 RPT-10 evidence is supporting only. | Finding remains `PARTIALLY VERIFIED`.        |
| `CH-05`           | `CH-05`, `BLK-24`                                      | SMTP qualification closure                         | Require real provider send/response/bounce/timeout evidence and Phase 3 owner acceptance, or exclude from release scope.                                                                                        | Finding remains `PARTIALLY VERIFIED`.        |

## 5. Canonical blocker-by-blocker owner plan

**Description rule:** each row records both the exact original source description where a source register or Phase 3 record assigns one and the exact canonical matrix finding. Derived rows state that no separate source ID was assigned. Both texts are preserved; neither replaces the other.

**Priority rule:** no row receives a proposed priority different from its current canonical priority. Therefore no separate proposed-priority values are recorded. Every priority below is copied unchanged from the canonical matrix.

**Package rule:** the recommended primary package is the package that owns the row's next required closure or decision. Secondary dependencies are described in the row but do not change the one-primary-package mapping in `docs/RELEASE-BLOCKERS-PACKAGE-TRACEABILITY.md`.

### BLK-01

- **Canonical ID / phase:** `BLK-01` — Phase 1.
- **Original source description:** Earlier independent audit found missing audit actor/request correlation on Phase 1 mutations.
- **Canonical matrix finding:** Missing audit actor/request correlation on Phase 1 mutations.
- **Current status:** `CLOSED — VERIFIED`.
- **Current priority:** `P3 — Non-blocking improvement`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-01; `docs/evidence/PHASE-1-REMEDIATION-BACKEND-E2E.log`; `docs/evidence/PHASE-1-2-FINAL-PHASE1-E2E.log`
- **Release impact:** No independent release impact remains; preserve the historical closure and use it as a regression baseline.
- **Root dependency:** None; historical record only.
- **Recommended action:** Do not reopen or remediate. Include in Package H regression verification only if authorized.
- **Environment/credentials:** None.
- **Owner approval requirement:** None to preserve; owner required for any verdict change.
- **Objective closure criteria:** Historical closure: structured logs/audit rows carry actor and request ID and are regression-tested. No current action.
- **Independent verification requirement:** Confirm cited evidence remains present and shows no regression; do not perform new closure work.
- **Recommended package:** Package H.

### BLK-02

- **Canonical ID / phase:** `BLK-02` — Phase 1.
- **Original source description:** Earlier insecure CSRF fallback could permit an unprotected mutation when the cookie was unavailable.
- **Canonical matrix finding:** Insecure CSRF fallback could permit an unprotected mutation when the cookie was unavailable.
- **Current status:** `CLOSED — VERIFIED`.
- **Current priority:** `P3 — Non-blocking improvement`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-02; `docs/evidence/PHASE-1-REMEDIATION-BACKEND-E2E.log`; `frontend/src/lib/server/session.ts`
- **Release impact:** No independent release impact remains; preserve as a security-control regression baseline.
- **Root dependency:** None; historical record only.
- **Recommended action:** Do not reopen or remediate; include in Package H regression verification only.
- **Environment/credentials:** None.
- **Owner approval requirement:** None to preserve; owner required for any verdict change.
- **Objective closure criteria:** Historical closure: CSRF failures fail closed and regression tests pass.
- **Independent verification requirement:** Confirm the cited implementation and tests still fail closed; no new implementation is proposed.
- **Recommended package:** Package H.

### BLK-03

- **Canonical ID / phase:** `BLK-03` — Phase 1.
- **Original source description:** Earlier production auth-policy overrides could weaken lockout/password controls.
- **Canonical matrix finding:** Production auth-policy overrides could weaken lockout/password controls.
- **Current status:** `CLOSED — VERIFIED`.
- **Current priority:** `P3 — Non-blocking improvement`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-03; `docs/evidence/PHASE-1-REMEDIATION-BACKEND-E2E.log`; `backend/src/config/env.validation.ts`
- **Release impact:** No independent release impact remains; preserve as an auth-policy regression baseline.
- **Root dependency:** None; historical record only.
- **Recommended action:** Do not reopen or remediate; include in Package H regression verification only.
- **Environment/credentials:** None.
- **Owner approval requirement:** None to preserve; owner required for any verdict change.
- **Objective closure criteria:** Historical closure: production validation rejects unsafe overrides.
- **Independent verification requirement:** Confirm cited validation and regression evidence remain intact.
- **Recommended package:** Package H.

### BLK-04

- **Canonical ID / phase:** `BLK-04` — Phase 1/2.
- **Original source description:** OpenAPI response-schema references were dangling, breaking the generated API contract.
- **Canonical matrix finding:** OpenAPI response-schema references were dangling, breaking the generated API contract.
- **Current status:** `CLOSED — VERIFIED`.
- **Current priority:** `P3 — Non-blocking improvement`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-04; `docs/evidence/PHASE-1-2-FINAL-OPENAPI-STRUCTURE.log` (`missingRefs: []`); `docs/evidence/PHASE-1-2-FINAL-OPENAPI-FIXED.json`
- **Release impact:** No independent release impact remains for freshly generated contracts; archived snapshots are tracked only by `OAS-ARCHIVE-01`.
- **Root dependency:** None for the historical finding; archived artifacts are a separate row.
- **Recommended action:** Preserve closure; do not merge with `OAS-ARCHIVE-01`.
- **Environment/credentials:** None.
- **Owner approval requirement:** None to preserve; owner required for any verdict change.
- **Objective closure criteria:** Historical closure: fresh generated contract resolves every `$ref`. Archived snapshot gap is tracked separately as `OAS-ARCHIVE-01`.
- **Independent verification requirement:** Confirm `missingRefs: []` evidence for fresh generation and confirm no historical relabeling.
- **Recommended package:** Package H.

### BLK-05

- **Canonical ID / phase:** `BLK-05` — Phase 2.
- **Original source description:** Project description accepted 5000 characters although SRS maximum is 2000.
- **Canonical matrix finding:** Project description accepted 5000 characters although the SRS maximum is 2000.
- **Current status:** `CLOSED — VERIFIED`.
- **Current priority:** `P3 — Non-blocking improvement`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-05; `docs/evidence/PHASE-1-2-FINAL-UNIT-TESTS.log`
- **Release impact:** No independent release impact remains; regression baseline for Phase 2 validation.
- **Root dependency:** None; historical record only.
- **Recommended action:** Do not reopen; include in Package C/H regression checks only.
- **Environment/credentials:** None.
- **Owner approval requirement:** None to preserve; owner required for any verdict change.
- **Objective closure criteria:** Historical closure: backend and frontend reject `>2000` with regression tests.
- **Independent verification requirement:** Confirm cited tests remain present and no regression appears in Package C.
- **Recommended package:** Package H.

### BLK-06

- **Canonical ID / phase:** `BLK-06` — Phase 2.
- **Original source description:** Archived-project attachment upload was allowed for non-owners.
- **Canonical matrix finding:** Archived-project attachment upload was allowed for non-owners.
- **Current status:** `CLOSED — VERIFIED`.
- **Current priority:** `P3 — Non-blocking improvement`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-06; `docs/evidence/PHASE-1-2-FINAL-PHASE2-E2E.log`
- **Release impact:** No independent release impact remains; regression baseline for archived-project authorization.
- **Root dependency:** None; historical record only.
- **Recommended action:** Do not reopen; include in Package C/H regression checks only.
- **Environment/credentials:** None.
- **Owner approval requirement:** None to preserve; owner required for any verdict change.
- **Objective closure criteria:** Historical closure: archived upload returns `403` for non-owners and succeeds for owners.
- **Independent verification requirement:** Confirm authorization assertions remain intact in cited E2E evidence.
- **Recommended package:** Package H.

### BLK-07

- **Canonical ID / phase:** `BLK-07` — Phase 2.
- **Original source description:** Invalid, cross-project or inactive assignee returned `403` instead of required `422`.
- **Canonical matrix finding:** Invalid, cross-project or inactive assignee returned `403` instead of required `422`.
- **Current status:** `CLOSED — VERIFIED`.
- **Current priority:** `P3 — Non-blocking improvement`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-07; `docs/evidence/PHASE-1-2-FINAL-PHASE2-E2E.log`
- **Release impact:** No independent release impact remains; regression baseline for assignee validation.
- **Root dependency:** None; historical record only.
- **Recommended action:** Do not reopen; include in Package C/H regression checks only.
- **Environment/credentials:** None.
- **Owner approval requirement:** None to preserve; owner required for any verdict change.
- **Objective closure criteria:** Historical closure: assignee validation returns `422` in unit/integration tests.
- **Independent verification requirement:** Confirm the `422` assertions remain present and unweakened.
- **Recommended package:** Package H.

### BLK-08

- **Canonical ID / phase:** `BLK-08` — Phase 2.
- **Original source description:** E2E expectations referenced stale notification job names after the job contract changed.
- **Canonical matrix finding:** E2E expectations referenced stale notification job names after the job contract changed.
- **Current status:** `CLOSED — VERIFIED`.
- **Current priority:** `P3 — Non-blocking improvement`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-08; `docs/evidence/PHASE-2-REMEDIATION-BACKEND-E2E.log`; `docs/evidence/PHASE-1-2-FINAL-PHASE2-E2E.log`
- **Release impact:** No independent release impact remains; regression baseline for notification job contract assertions.
- **Root dependency:** None; historical record only.
- **Recommended action:** Do not reopen; retain the passing assertions during Package C combined-rerun work.
- **Environment/credentials:** None.
- **Owner approval requirement:** None to preserve; owner required for any verdict change.
- **Objective closure criteria:** Historical closure: assertions match the current notification job/type contract and all 17 tests pass.
- **Independent verification requirement:** Confirm the 17-test evidence and current assertions remain intact.
- **Recommended package:** Package H.

### BLK-09

- **Canonical ID / phase:** `BLK-09` — Phase 1/2.
- **Original source description:** Fresh browser harness initially used the wrong seeded admin, accumulated Redis login lockout keys, omitted the API URL override and started the worker without required env, producing 5 then 1 transient failures.
- **Canonical matrix finding:** Fresh browser harness initially used wrong seeded admin, accumulated Redis lockout keys, omitted API URL override and started worker without required env.
- **Current status:** `CLOSED — VERIFIED`.
- **Current priority:** `P3 — Non-blocking improvement`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-09; `docs/evidence/PHASE-1-2-FINAL-PLAYWRIGHT-RETRY-4.log`; `docs/evidence/PHASE-1-2-FINAL-BROWSER-WORKER-RETRY.log`
- **Release impact:** No independent release impact remains; browser-harness regression baseline.
- **Root dependency:** None; historical record only.
- **Recommended action:** Do not reopen; preserve correct seeded-admin, env and worker setup in any Package C/H rerun.
- **Environment/credentials:** None.
- **Owner approval requirement:** None to preserve; owner required for any verdict change.
- **Objective closure criteria:** Historical closure: final full browser run passes 24/24 with correct env.
- **Independent verification requirement:** Confirm 24/24 evidence and correct harness configuration remain recorded.
- **Recommended package:** Package H.

### BLK-10

- **Canonical ID / phase:** `BLK-10` — Phase 1/2.
- **Original source description:** Docker CLI/Compose is unavailable, so Compose networking, local volumes and production image runtime cannot be exercised.
- **Canonical matrix finding:** Docker CLI/Compose unavailable; Compose networking, volumes and production image runtime cannot be exercised.
- **Current status:** `BLOCKED — ENVIRONMENT`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-10; `docs/evidence/PHASE-1-2-FINAL-CLOSURE-ENVIRONMENT.log`; `docs/evidence/PHASE-1-3-INHERITED-BLOCKERS-INSPECTION.log` (`DOCKER=UNAVAILABLE`)
- **Release impact:** Blocks release runtime assurance; declarative Compose files are not runtime evidence.
- **Root dependency:** Docker-capable authorized host and DevOps/release-owner provisioning (`APV-07`).
- **Recommended action:** If approved later, provide Compose config, stack startup, health/volume and production-image evidence in Package E; otherwise retain explicit owner acceptance of the local-only posture.
- **Environment/credentials:** Docker/Compose runtime and production-like host; no SMTP/S3 secret values required.
- **Owner approval requirement:** Yes — environment access and any explicit acceptance of document-only posture.
- **Objective closure criteria:** `docker compose config` succeeds, Compose stack starts, health checks/volumes pass, and production images build and run with recorded evidence.
- **Independent verification requirement:** Independent reviewer verifies raw Compose/image logs and confirms no simulated runtime is presented as production evidence.
- **Recommended package:** Package E.

### BLK-11

- **Canonical ID / phase:** `BLK-11` — Phase 1/2.
- **Original source description:** No production TLS/reverse-proxy configuration or runtime evidence exists. Helmet/HSTS is present in application code only.
- **Canonical matrix finding:** No production TLS/reverse-proxy configuration or runtime evidence; Helmet/HSTS exists only in application code.
- **Current status:** `BLOCKED — ENVIRONMENT`.
- **Current priority:** `P0 — Release critical/security`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-11; `docs/evidence/PHASE-1-2-FINAL-CLOSURE-ENVIRONMENT.log`; `docs/PHASE-4-REMEDIATION-SECURITY-REVIEW.md`
- **Release impact:** Release-critical security gate; application headers alone do not establish transport protection.
- **Root dependency:** Production ingress and valid certificate configuration (`APV-08`).
- **Recommended action:** If approved later, verify ingress TLS termination, HTTP redirect, certificate validity and request flow in Package E; otherwise preserve explicit owner acceptance, not an invented acceptance.
- **Environment/credentials:** Production or production-like ingress, proxy config and certificates; secret values must not be printed.
- **Owner approval requirement:** Yes — ingress access and any explicit acceptance of local-only posture.
- **Objective closure criteria:** Production ingress terminates TLS, redirects HTTP, presents valid certificates and request flow is verified; or explicit owner acceptance.
- **Independent verification requirement:** Independent reviewer verifies ingress/runtime evidence and certificate validity without exposing private keys.
- **Recommended package:** Package E.

### BLK-12

- **Canonical ID / phase:** `BLK-12` — Phase 1/2.
- **Original source description:** No load-test measurement proves p95 `<200 ms` reads and `<400 ms` writes under normal load.
- **Canonical matrix finding:** No load-test measurement proves p95 `<200 ms` reads and `<400 ms` writes.
- **Current status:** `BLOCKED — ENVIRONMENT`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-12; `docs/PHASE-1-2-FINAL-ACCEPTANCE.md` APV-09; `docs/evidence/PHASE-1-2-FINAL-CLOSURE-ENVIRONMENT.log`
- **Release impact:** Blocks performance acceptance; functional passes are not p95 evidence.
- **Root dependency:** Approved load plan and representative production-like environment (`APV-09`).
- **Recommended action:** If approved later, run an approved load test and attach raw p95 results in Package E; otherwise retain explicit owner acceptance of the unverified target.
- **Environment/credentials:** Production-like runtime and load-generation capability; no provider secrets required.
- **Owner approval requirement:** Yes — load plan/thresholds and any explicit acceptance.
- **Objective closure criteria:** Approved load test produces raw p95 results for representative read/write routes under agreed normal load; or explicit owner acceptance.
- **Independent verification requirement:** Independent reviewer validates test conditions, raw results and threshold interpretation.
- **Recommended package:** Package E.

### BLK-13

- **Canonical ID / phase:** `BLK-13` — Phase 1/2.
- **Original source description:** SMTP host/user/password are empty; real provider delivery is unavailable. Development inbox and queue contract are verified.
- **Canonical matrix finding:** SMTP host/user/password empty; real provider delivery unavailable. Development inbox and queue contract verified.
- **Current status:** `BLOCKED — EXTERNAL DEPENDENCY`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-13; `docs/evidence/PHASE-1-2-FINAL-CLOSURE-ENVIRONMENT.log`; `docs/evidence/PHASE-4-REMEDIATION-ENVIRONMENT.log`
- **Release impact:** Blocks real email delivery assurance and the real SMTP failure path needed by `CH-04`/`CH-05`.
- **Root dependency:** Real SMTP provider and controlled credentials (`APV-10`).
- **Recommended action:** If approved later, configure a controlled provider and verify real send/bounce/timeout plus failure-to-DLQ behavior in Package F; do not present development inbox as provider evidence.
- **Environment/credentials:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`; all were `UNSET_OR_EMPTY`, and no value may be printed.
- **Owner approval requirement:** Yes — provider provisioning and any residual risk acceptance.
- **Objective closure criteria:** Real SMTP send, bounce/timeout handling and provider credentials verified in a controlled environment; no simulated delivery claimed as production.
- **Independent verification requirement:** Independent reviewer verifies provider logs and a no-secret-disclosure check; controlled recipients only.
- **Recommended package:** Package F.

### BLK-14

- **Canonical ID / phase:** `BLK-14` — Phase 2.
- **Original source description:** S3-compatible endpoint/bucket/credentials are empty; only local disk and the SigV4 adapter unit contract are verified.
- **Canonical matrix finding:** S3-compatible endpoint/bucket/credentials empty; only local disk and SigV4 adapter unit contract verified.
- **Current status:** `BLOCKED — EXTERNAL DEPENDENCY`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-14; `docs/evidence/PHASE-1-2-FINAL-CLOSURE-ENVIRONMENT.log`; `docs/evidence/PHASE-1-2-FINAL-PHASE2-E2E.log`
- **Release impact:** Blocks real attachment/object-storage assurance; local disk and unit SigV4 contracts are insufficient.
- **Root dependency:** Real S3-compatible provider and controlled credentials (`APV-11`).
- **Recommended action:** If approved later, configure provider and verify upload/download/delete/signed URL in Package F.
- **Environment/credentials:** `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`; all were `UNSET_OR_EMPTY`, and no value may be printed.
- **Owner approval requirement:** Yes — provider provisioning and any residual risk acceptance.
- **Objective closure criteria:** Real object-storage upload/download/delete/signed URL verified with configured provider.
- **Independent verification requirement:** Independent reviewer verifies provider logs, object cleanup and no-secret disclosure.
- **Recommended package:** Package F.

### BLK-15

- **Canonical ID / phase:** `BLK-15` — Phase 1/2.
- **Original source description:** `E:\DelFlow` is not a Git repository; no commit history, PR review, signing or Conventional Commit ordering can exist.
- **Canonical matrix finding:** `E:\DelFlow` is not a Git repository; no history, PR review, signing or Conventional Commit ordering can exist.
- **Current status:** `BLOCKED — ENVIRONMENT`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-15; `docs/evidence/PHASE-1-2-FINAL-CLOSURE-ENVIRONMENT.log`; `docs/evidence/PHASE-1-3-INHERITED-BLOCKERS-INSPECTION.log`
- **Release impact:** Blocks repository-history, review and signing assurance.
- **Root dependency:** Repository/repository-policy provisioning and owner decision (`APV-12`).
- **Recommended action:** If approved later, establish repository history, PR traceability, branch/commit policy and signing evidence in Package E; no Git operation is authorized by this plan.
- **Environment/credentials:** Git repository and policy configuration; no secret value required.
- **Owner approval requirement:** Yes — repository ownership and any explicit acceptance of absent history.
- **Objective closure criteria:** Repository with commit history, PR/traceability, required branch/commit policy and signing evidence; or explicit owner acceptance.
- **Independent verification requirement:** Independent reviewer verifies repository state and policy evidence without rewriting history.
- **Recommended package:** Package E.

### BLK-16

- **Canonical ID / phase:** `BLK-16` — Phase 1/2.
- **Original source description:** Production dependency audit reported 29 vulnerabilities: 10 high, 18 moderate, 1 low.
- **Canonical matrix finding:** Production dependency audit reported 29 vulnerabilities: 10 high, 18 moderate, 1 low.
- **Current status:** `CLOSED — VERIFIED`.
- **Current priority:** `P3 — Non-blocking improvement`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-16; `docs/PHASE-1-2-DEPENDENCY-SECURITY-REVIEW.md`; `docs/evidence/PHASE-1-2-REMEDIATION-FINAL-PRODUCTION-AUDIT-AFTER-WORKER-FIX-20261129.log`
- **Evidence-name note:** the source register's `docs/evidence/PHASE-1-2-DEPENDENCY-SECURITY-REVIEW.md` path is absent; the matrix uses the existing `docs/PHASE-1-2-DEPENDENCY-SECURITY-REVIEW.md`. No source was repaired.
- **Release impact:** No independent release impact remains; closure was by implementation and fresh audit, not waiver.
- **Root dependency:** None; historical record only.
- **Recommended action:** Do not reopen stale advisory rows or request invented risk acceptance; include in Package H regression verification only.
- **Environment/credentials:** None.
- **Owner approval requirement:** None to preserve; owner required for any verdict change.
- **Objective closure criteria:** Historical closure: targeted upgrades/overrides and two fresh clean production audits. No owner risk acceptance needed or invented.
- **Independent verification requirement:** Confirm the two fresh audit logs and absence of material regressions.
- **Recommended package:** Package H.

### BLK-17

- **Canonical ID / phase:** `BLK-17` — Phase 1/2.
- **Original source description:** SRS names `@Exclude()` explicitly; implementation uses narrow Prisma `select` allow-lists and DTOs, with no `@Exclude()` decorator.
- **Canonical matrix finding:** SRS names literal `@Exclude()`; implementation uses narrow Prisma `select` allow-lists and DTOs.
- **Current status:** `PENDING — OWNER DECISION`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-17; `docs/PHASE-1-2-FINAL-ACCEPTANCE.md` APV-02; `docs/PHASE-1-2-DEVIATION-DECISIONS.md` DEV-02
- **Release impact:** Blocks strict SRS mechanism acceptance; no secret leakage was verified, but equivalence has not been owner-approved.
- **Root dependency:** `APV-02` owner decision.
- **Recommended action:** Decide first in Package A. If equivalence is accepted, preserve controls; if literal `@Exclude()` is required, implement and retest later in Package B only after authorization.
- **Environment/credentials:** Decision requires none; implementation path requires local disposable runtime only.
- **Owner approval requirement:** Yes — `APV-02`.
- **Objective closure criteria:** Owner accepts safe selects as equivalent, or literal `@Exclude()` output shaping is implemented and re-tested. No decision was made in this assessment.
- **Independent verification requirement:** Verify the dated decision record; if implementation is chosen, independently verify output-shaping tests and no secret-field leakage.
- **Recommended package:** Package A.

### BLK-18

- **Canonical ID / phase:** `BLK-18` — Phase 1/2.
- **Original source description:** SRS names `@nestjs/throttler`; implementation uses a Redis-backed fail-closed `RateLimitGuard`.
- **Canonical matrix finding:** SRS names `@nestjs/throttler`; implementation uses Redis-backed fail-closed `RateLimitGuard`.
- **Current status:** `PENDING — OWNER DECISION`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-18; `docs/PHASE-1-2-FINAL-ACCEPTANCE.md` APV-03; `docs/PHASE-1-2-DEVIATION-DECISIONS.md` DEV-03
- **Release impact:** Blocks strict library/mechanism acceptance; equivalent fail-closed behavior is verified but not owner-approved as equivalent.
- **Root dependency:** `APV-03` owner decision.
- **Recommended action:** Decide first in Package A. If equivalence is accepted, preserve the guard; if `@nestjs/throttler` is required, implement Redis-backed replacement and retest later in Package B only after authorization.
- **Environment/credentials:** Decision requires none; implementation path requires Redis-backed local runtime.
- **Owner approval requirement:** Yes — `APV-03`.
- **Objective closure criteria:** Owner accepts equivalent guard, or `@nestjs/throttler` backed by Redis is implemented and re-tested. No decision was made in this assessment.
- **Independent verification requirement:** Verify the dated decision record; if implementation is chosen, verify fail-closed behavior and rate-limit assertions.
- **Recommended package:** Package A.

### BLK-19

- **Canonical ID / phase:** `BLK-19` — Phase 1/2.
- **Original source description:** Failed critical jobs were recorded in `bullmq_jobs` and logged, but no separate dead-letter queue was implemented.
- **Canonical matrix finding:** Failed critical jobs lacked a separate dead-letter queue.
- **Current status:** `CLOSED — VERIFIED`.
- **Current priority:** `P3 — Non-blocking improvement`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-19; `docs/PHASE-1-2-FOUR-MECHANISMS-REVIEW.md` §1; `docs/evidence/PHASE-1-2-REMEDIATION-WORKER-DI-UNIT-20261129.log`
- **Release impact:** No independent release impact remains; closure was implementation evidence, not waiver. Phase 4 RPT-10 evidence is later supporting context only.
- **Root dependency:** None; historical record only.
- **Recommended action:** Do not confuse with `CH-04`; preserve this closure and keep Phase 3 qualification separate.
- **Environment/credentials:** None.
- **Owner approval requirement:** None to preserve; owner required for any verdict change.
- **Objective closure criteria:** Historical closure: dedicated terminal-failure DLQ with alert, redaction, admin inspection and no automatic consumer.
- **Independent verification requirement:** Confirm cited implementation evidence remains intact and that `CH-04` is not implicitly closed by it.
- **Recommended package:** Package H.

### BLK-20

- **Canonical ID / phase:** `BLK-20` — Phase 1/2.
- **Original source description:** Phase 1/2 migrations used `TIMESTAMP(3)` and plain `deleted_at` indexes instead of `timestamptz` and partial `WHERE deleted_at IS NULL` indexes.
- **Canonical matrix finding:** Phase 1/2 migrations used `TIMESTAMP(3)` and plain indexes instead of `timestamptz` and partial `deleted_at IS NULL` indexes.
- **Current status:** `CLOSED — VERIFIED`.
- **Current priority:** `P3 — Non-blocking improvement`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-20; `docs/PHASE-1-2-FOUR-MECHANISMS-REVIEW.md` §§2–3; `docs/evidence/PHASE-1-2-REMEDIATION-DB-VERIFICATION-INDEX-20261129.md`
- **Release impact:** No independent release impact remains; production database status is separately tracked by `INFRA-DB-01`.
- **Root dependency:** None for historical closure; separate release-DB verification remains.
- **Recommended action:** Preserve closure; do not repeat migration work unless regression evidence appears.
- **Environment/credentials:** None for historical evidence; no production database is contacted by this plan.
- **Owner approval requirement:** None to preserve; owner/DBA required for any release-database operation.
- **Objective closure criteria:** Historical closure: forward-only migration, strict instants, six named partial indexes, preservation and plan verification.
- **Independent verification requirement:** Confirm migration and plan evidence remain intact; keep `INFRA-DB-01` distinct.
- **Recommended package:** Package H.

### BLK-21

- **Canonical ID / phase:** `BLK-21` — Phase 1/2.
- **Original source description:** `backend/src/common` imported permissions/users/redis domain symbols although SRS says common must know no business domain.
- **Canonical matrix finding:** `backend/src/common` imported permissions/users/redis domain symbols, violating the domain-free boundary.
- **Current status:** `CLOSED — VERIFIED`.
- **Current priority:** `P3 — Non-blocking improvement`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-21; `docs/PHASE-1-2-FOUR-MECHANISMS-REVIEW.md` §4; `backend/test/common-boundary.spec.ts`
- **Release impact:** No independent release impact remains; architectural boundary regression baseline.
- **Root dependency:** None; historical record only.
- **Recommended action:** Do not reopen; include in Package H regression verification only.
- **Environment/credentials:** None.
- **Owner approval requirement:** None to preserve; owner required for any verdict change.
- **Objective closure criteria:** Historical closure: neutral contracts and mechanical circular-import regression check.
- **Independent verification requirement:** Confirm the boundary regression test remains present and passing.
- **Recommended package:** Package H.

### BLK-22

- **Canonical ID / phase:** `BLK-22` — Phase 1/2.
- **Original source description:** All success responses, including login, use `{statusCode,data,requestId,timestamp}`; SRS §6.1 shows a raw token/user object.
- **Canonical matrix finding:** All success responses, including login, use `{statusCode,data,requestId,timestamp}`; SRS §6.1 shows a raw token/user object.
- **Current status:** `PENDING — OWNER DECISION`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-22; `docs/PHASE-1-2-FINAL-ACCEPTANCE.md` APV-01; `docs/PHASE-1-2-DEVIATION-DECISIONS.md` DEV-01
- **Release impact:** Blocks API-contract acceptance; structural contract validity does not supply owner acceptance of the raw §6.1 example.
- **Root dependency:** `APV-01` owner decision.
- **Recommended action:** Decide first in Package A. If raw login shape is required, update contract/tests/BFF later in Package B only after authorization; otherwise preserve the accepted-equivalent envelope.
- **Environment/credentials:** Decision requires none; implementation path requires local disposable runtime and contract tests.
- **Owner approval requirement:** Yes — `APV-01`.
- **Objective closure criteria:** Owner accepts the consistent envelope, or raw login shape is implemented with contract/tests updated. No decision was made in this assessment.
- **Independent verification requirement:** Verify the dated decision record; if implementation is chosen, independently verify contract, browser and BFF behavior.
- **Recommended package:** Package A.

### BLK-23

- **Canonical ID / phase:** `BLK-23` — Phase 1/2.
- **Original source description:** `pnpm format:check` exits 1 only on three untouched `docs/PHASE-3-*` files and five raw audit JSON evidence files kept byte-for-byte unaltered. All in-scope changed docs and source are Prettier-clean.
- **Canonical matrix finding:** Repo-wide format gate exits 1 on three untouched Phase 3 docs and five raw Phase 1/2 audit JSON evidence files.
- **Current status:** `PENDING — OWNER DECISION`.
- **Current priority:** `P2 — Documentation, quality or maintainability`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-23; `docs/evidence/PHASE-1-3-INHERITED-BLOCKERS-INSPECTION.log` §7 (exact eight files); `docs/PHASE-1-2-FINAL-ACCEPTANCE.md` APV-14
- **Status-record note:** the source register records `OPEN — OUT OF SCOPE`; the canonical matrix records `PENDING — OWNER DECISION`. The canonical status is preserved without rewriting the register.
- **Release impact:** Keeps the repository-wide formatting gate red unless waived; formatting historical evidence has preservation risk.
- **Root dependency:** `APV-14` decision to waive or authorize Phase 3 formatting.
- **Recommended action:** Decide in Package A. If repair is authorized, apply it only to the eight named files in Package G; otherwise record a specific waiver. This plan changes none of them.
- **Environment/credentials:** Prettier toolchain only; no external credentials. Phase 3 owner authorization required before touching Phase 3 files.
- **Owner approval requirement:** Yes — waiver or formatting authorization.
- **Objective closure criteria:** Repo-wide Prettier check passes, or release owner grants a documented waiver for the eight out-of-scope files. No Phase 3 file was modified in this assessment.
- **Independent verification requirement:** Verify either Prettier exit 0 for the exact eight files or the recorded waiver scope; confirm historical contents were preserved if waived.
- **Recommended package:** Package A.

### BLK-24

- **Canonical ID / phase:** `BLK-24` — Combined.
- **Original source description:** Inherited Phase 3 items `CH-04`, `CH-05`, `SCH-02`, `DASH-03` remain `PARTIALLY VERIFIED`, so the combined release cannot be accepted even though Phase 1/2 files are clean.
- **Canonical matrix finding:** Inherited Phase 3 items `CH-04`, `CH-05`, `SCH-02`, `DASH-03` remain `PARTIALLY VERIFIED`, blocking combined release.
- **Current status:** `PARTIALLY VERIFIED`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-1-2-RELEASE-BLOCKER-REGISTER.md` BLK-24; `docs/PHASE-3-ACCEPTANCE-REPORT.md` §2.2; `docs/PHASE-3-REQUIREMENTS-TRACEABILITY.md` §9; `docs/evidence/PHASE-4-OWNER-DECISION-20261129.md`
- **Release impact:** Umbrella combined-release gate. It is one matrix row and not a separate defect from its four enumerated qualifications.
- **Root dependency:** All four Phase 3 qualification rows plus `APV-15` scope decision.
- **Recommended action:** Resolve or explicitly exclude each component in Package D; do not close the umbrella row independently.
- **Environment/credentials:** Depends on the four components; no single credential set applies.
- **Owner approval requirement:** Yes — Phase 3 owner and release owner.
- **Objective closure criteria:** Each component is independently closed and accepted by its owner, or the release owner explicitly excludes Phase 3 from the release scope.
- **Independent verification requirement:** Independent reviewer checks each component closure/exclusion and confirms no component is inferred from Phase 4 evidence alone.
- **Recommended package:** Package D.

### CH-04

- **Canonical ID / phase:** `CH-04` — Phase 3.
- **Original source description:** Failed-job tracking, relevant queue state and permission-gated redacted admin visibility are implemented. A separate named DLQ transport and real SMTP failure-to-DLQ behavior were not evidenced or exercised.
- **Canonical matrix finding:** Named DLQ and real failure-to-DLQ transport behavior were not evidenced in Phase 3.
- **Current status:** `PARTIALLY VERIFIED`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-3-ACCEPTANCE-REPORT.md` §2.2; `docs/PHASE-3-REQUIREMENTS-TRACEABILITY.md` row CH-04; `docs/evidence/PHASE-4-REMEDIATION-REPORTS-QUEUE.log`; `docs/evidence/PHASE-4-REMEDIATION-DLQ-UNIT.log`
- **Release impact:** Keeps Phase 3 and combined release blocked; Phase 4 RPT-10 evidence supports named-DLQ behavior but does not close the real SMTP failure path or obtain Phase 3 owner acceptance.
- **Root dependency:** Phase 3 owner closure standard; Redis/worker runtime; real SMTP failure path; `CH-05`/Package F context.
- **Recommended action:** If approved later, verify named DLQ transport, redaction, admin gate, replay and real failure-to-DLQ in Package D, using Package E/F runtime as needed; preserve Phase 4 evidence as supporting only.
- **Environment/credentials:** Disposable/production-like Redis and worker runtime; real SMTP configuration for the real failure path; no secret values printed.
- **Owner approval requirement:** Yes — Phase 3 owner closure/release scope.
- **Objective closure criteria:** Named DLQ transport, real failure-to-DLQ behavior, redaction, admin gate and replay are independently verified; real SMTP failure path verified where applicable; Phase 3 owner accepts closure.
- **Independent verification requirement:** Independent reviewer verifies named entries, authorization, redaction, replay idempotency and the real SMTP failure path; confirms Phase 3 owner acceptance.
- **Recommended package:** Package D.

### CH-05

- **Canonical ID / phase:** `CH-05` — Phase 3.
- **Original source description:** Queue processing, state recording and simulated development inbox behavior are verified. Real SMTP delivery and provider response handling remain unverified because credentials and provider connectivity were unavailable.
- **Canonical matrix finding:** Real SMTP delivery and provider response handling unverified; only development inbox behavior verified.
- **Current status:** `PARTIALLY VERIFIED`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-3-ACCEPTANCE-REPORT.md` §2.2; `docs/PHASE-3-REQUIREMENTS-TRACEABILITY.md` row CH-05; `docs/PHASE-3-SECURITY-REVIEW.md` §1.1; `docs/evidence/PHASE-4-REMEDIATION-ENVIRONMENT.log`
- **Release impact:** Keeps Phase 3/combined release blocked; development-inbox evidence cannot establish provider delivery.
- **Root dependency:** Real SMTP provider and Phase 3 owner closure (`APV-10`/`APV-15`).
- **Recommended action:** If approved later, verify real provider send, response, bounce/timeout and controlled delivery in Packages F/D; otherwise retain the qualification or explicit exclusion.
- **Environment/credentials:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`; all were `UNSET_OR_EMPTY`; no value may be printed.
- **Owner approval requirement:** Yes — provider provisioning, Phase 3 owner acceptance and release scope.
- **Objective closure criteria:** Real SMTP send, provider response handling, bounce/timeout behavior and credential-controlled delivery verified without simulating production.
- **Independent verification requirement:** Independent reviewer verifies controlled provider logs, response/failure handling and no-secret disclosure.
- **Recommended package:** Package D.

### SCH-02

- **Canonical ID / phase:** `SCH-02` — Phase 3.
- **Original source description:** The `0 8 * * *` UTC cron registration is verified, but `NotificationService.processDailySummary()` creates due-soon notifications for tasks due within 48 hours. This is not the SRS §13.7 per-user open/overdue daily summary digest email.
- **Canonical matrix finding:** `0 8 * * *` cron is registered, but the daily path creates due-soon notifications for tasks due within 48 hours, not the SRS §13.7 per-user open/overdue digest email.
- **Current status:** `PARTIALLY VERIFIED`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-3-ACCEPTANCE-REPORT.md` §2.2 and §5 item 8; `docs/PHASE-3-REQUIREMENTS-TRACEABILITY.md` row SCH-02; `docs/PHASE-3-SECURITY-REVIEW.md` §1.1
- **Locator note:** the canonical reference says §5 item 8; the scheduling item is actually in §4 lines 87–99 of `docs/PHASE-3-ACCEPTANCE-REPORT.md`. The reference is preserved as recorded and the report is not edited.
- **Release impact:** Keeps Phase 3/combined release blocked because the implemented daily path does not match the cited SRS digest semantics.
- **Root dependency:** SRS interpretation decision and Phase 3 owner acceptance.
- **Recommended action:** Decide in Package A whether to require literal SRS §13.7 behavior or approve the documented interpretation; implementation, if chosen, belongs in Package D.
- **Environment/credentials:** Decision requires none; implementation/verification requires scheduler control and representative user/timezone data.
- **Owner approval requirement:** Yes — interpretation and closure/exclusion.
- **Objective closure criteria:** Either implement and independently verify the SRS §13.7 per-user open/overdue daily digest with timezone-aware boundaries, or obtain explicit owner-approved interpretation.
- **Independent verification requirement:** Independent reviewer verifies per-user recipients, open/overdue selection, timezone boundaries and delivered digest content, or verifies the exact owner interpretation record.
- **Recommended package:** Package D.

### DASH-03

- **Canonical ID / phase:** `DASH-03` — Phase 3.
- **Original source description:** Recent projects are ordered by `updatedAt` as an activity proxy. True most-recent-activity ordering has not been independently established, so exact SRS §19 compliance is not claimed.
- **Canonical matrix finding:** Recent projects ordered by `updatedAt` proxy; true most-recent-activity ordering not independently established.
- **Current status:** `PARTIALLY VERIFIED`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-3-ACCEPTANCE-REPORT.md` §2.2; `docs/PHASE-3-REQUIREMENTS-TRACEABILITY.md` row DASH-03; `docs/PHASE-3-SECURITY-REVIEW.md` §1.1
- **Release impact:** Keeps Phase 3/combined release blocked where true activity ordering is required.
- **Root dependency:** SRS interpretation decision and Phase 3 owner acceptance.
- **Recommended action:** Decide in Package A whether to require activity-based ordering or approve the documented interpretation; implementation/verification, if chosen, belongs in Package D.
- **Environment/credentials:** Decision requires none; verification requires activity data, membership isolation and browser assertions.
- **Owner approval requirement:** Yes — interpretation and closure/exclusion.
- **Objective closure criteria:** Order recent projects by independently verified activity evidence, excluding inaccessible/deleted records, with browser and integration assertions; or explicit owner-approved interpretation.
- **Independent verification requirement:** Independent reviewer verifies ordering against generated activity evidence and confirms inaccessible/deleted records are excluded, or verifies the exact owner interpretation record.
- **Recommended package:** Package D.

### DOC-01 / F-01

- **Canonical ID / phase:** `DOC-01 / F-01` — Phase 1.
- **Original source description:** DOC-01 requirement: “Source of truth: original SRS/TDD must define applicable Phase 1 requirements”; finding: “SRS/TDD labels itself Phase 0; Phase 1 detail comes from plan”. F-01: “Phase 1 requirements are not specified in the original SRS/TDD, so the audit must rely on the implementation plan as a secondary specification.”
- **Canonical matrix finding:** Original SRS/TDD (`docs/SRS-TDD.md`) labels itself Phase 0 and contains no Phase 1 feature requirements; the audit relied on the implementation plan.
- **Current status:** `PARTIALLY VERIFIED`.
- **Current priority:** `P2 — Documentation, quality or maintainability`.
- **Evidence reference:** `docs/PHASE-1-INDEPENDENT-AUDIT.md` DOC-01; `docs/PHASE-1-INDEPENDENT-AUDIT-REPORT.md` F-01 and line 153; `docs/evidence/PHASE-1-2-FINAL-SRS-EXCERPTS.txt`; `docs/PHASE-1-REQUIREMENTS-TRACEABILITY.md`
- **Release impact:** Keeps the historical Phase 1 documentation FAIL visible; it is a prerequisite for `DOC-03` and `REL-P1-AUDIT-01`.
- **Root dependency:** Owner confirmation of the hash-verified SRS phase mapping.
- **Recommended action:** Decide in Package A; if closure is approved, record the mapping in Package B without inventing missing Phase 1 SRS text.
- **Environment/credentials:** None; hash-verified SRS extracts only.
- **Owner approval requirement:** Yes — formal closure or explicit retention of the FAIL.
- **Objective closure criteria:** Later work uses the hash-verified PDF/decode and maps SRS sections to Phase 1, but no record explicitly reclassifies the historical FAIL and the SRS still does not label “Phase 1”. Owner confirms closure or retains the FAIL visibly; no requirement may be invented.
- **Independent verification requirement:** Independent reviewer verifies that closure wording distinguishes the original SRS limitation from later authoritative-SRS mapping and preserves the historical audit.
- **Recommended package:** Package B.

### DOC-02 / F-03

- **Canonical ID / phase:** `DOC-02 / F-03` — Phase 1.
- **Original source description:** DOC-02 requirement: “Review the named Phase 1 acceptance and test report documents”; finding: “Both paths are absent; existing report has a different filename”. F-03: “The prompt-named `PHASE-1-ACCEPTANCE.md` and `PHASE-1-TEST-REPORT.md` are absent.”
- **Canonical matrix finding:** Prompt-named `docs/PHASE-1-ACCEPTANCE.md` and `docs/PHASE-1-TEST-REPORT.md` were absent; existing report has a different filename.
- **Current status:** `OPEN — DOCUMENTATION`.
- **Current priority:** `P2 — Documentation, quality or maintainability`.
- **Evidence reference:** `docs/PHASE-1-INDEPENDENT-AUDIT.md` DOC-02 and specification note; `docs/PHASE-1-INDEPENDENT-AUDIT-REPORT.md` F-03 and line 153; `docs/PHASE-1-ACCEPTANCE-REPORT.md` exists
- **Release impact:** Documentation gate remains open; no existing file was renamed or created by this plan.
- **Root dependency:** Owner-approved equivalence mapping or creation of the two named documents.
- **Recommended action:** Decide in Package A; if named documents are required, create them in Package B. This plan creates neither.
- **Environment/credentials:** None.
- **Owner approval requirement:** Yes — equivalence mapping or named-document requirement.
- **Objective closure criteria:** Create the two named documents, or record an owner-approved equivalent mapping to `PHASE-1-ACCEPTANCE-REPORT.md`; then explicitly close DOC-02/F-03.
- **Independent verification requirement:** Independent reviewer verifies exact filenames or the approved mapping and explicit closure record.
- **Recommended package:** Package B.

### DOC-03

- **Canonical ID / phase:** `DOC-03` — Phase 1.
- **Original source description:** DOC-03 requirement: “Acceptance/security/API/plan/README/architecture documentation agrees with actual implementation”; finding: “Read against current code; BFF/CSRF, route set, schema and controls broadly match; omitted original Phase 1 SRS remains DOC-01”.
- **Canonical matrix finding:** Acceptance/security/API/plan/README/architecture documentation broadly matched implementation, but the omitted original Phase 1 SRS remained a FAIL.
- **Current status:** `PARTIALLY VERIFIED`.
- **Current priority:** `P2 — Documentation, quality or maintainability`.
- **Evidence reference:** `docs/PHASE-1-INDEPENDENT-AUDIT.md` DOC-03; `docs/PHASE-1-ACCEPTANCE-REPORT.md`; `docs/PHASE-1-SECURITY-REVIEW.md`; `docs/PHASE-1-API.md`; `docs/ARCHITECTURE.md`
- **Release impact:** Documentation FAIL remains tied to `DOC-01 / F-01`; contributes to the inherited audit gate.
- **Root dependency:** `DOC-01 / F-01` closure.
- **Recommended action:** After `DOC-01/F-01` closure is recorded, independently re-check named documentation in Package B; otherwise retain the FAIL visibly.
- **Environment/credentials:** None.
- **Owner approval requirement:** Yes — explicit closure or retention.
- **Objective closure criteria:** Close DOC-01 first, then independently re-check all named documentation against current code; record explicit closure or retain the historical FAIL visibly.
- **Independent verification requirement:** Independent reviewer re-checks each named document against current code and confirms `DOC-01/F-01` closure preceded the result.
- **Recommended package:** Package B.

### REL-P1-AUDIT-01 (derived)

- **Canonical ID / phase:** `REL-P1-AUDIT-01 (derived)` — Combined.
- **Original source description:** Derived row; no separate source ID was assigned. Phase 1 independent-audit `NOT ACCEPTED — BLOCKED` verdict and documentation/live-verification findings are inherited by Phases 2–4 as a release prerequisite.
- **Canonical matrix finding:** Phase 1 independent-audit `NOT ACCEPTED — BLOCKED` verdict and documentation/live-verification findings are inherited by Phases 2–4 as a release prerequisite.
- **Current status:** `PARTIALLY VERIFIED`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/PHASE-2-ACCEPTANCE-REPORT.md` §5; `docs/PHASE-3-SECURITY-REVIEW.md` §1; `docs/PHASE-4-ACCEPTANCE-REPORT.md` inherited-verdict block; `docs/evidence/PHASE-4-OWNER-DECISION-20261129.md`
- **Release impact:** Aggregate inherited release prerequisite; no later phase may relabel it without independent evidence and owner action.
- **Root dependency:** Closure of inherited Phase 1 findings plus independent re-audit.
- **Recommended action:** Preserve the historical audit; conduct Package H re-audit only after A–G closures, then present any verdict change to the owner.
- **Environment/credentials:** Evidence access only; no new production access is authorized by this plan.
- **Owner approval requirement:** Yes — release decision only after independent re-audit.
- **Objective closure criteria:** All inherited audit findings are independently re-audited and explicitly closed, and the release owner records a new verdict; no relabeling without evidence.
- **Independent verification requirement:** New independent audit report tracing each inherited finding; historical audit remains unchanged.
- **Recommended package:** Package H.

### E2E-COMBINED-01 (derived)

- **Canonical ID / phase:** `E2E-COMBINED-01 (derived)` — Phase 1/3/4.
- **Original source description:** Derived row; no separate source ID was assigned. Combined backend E2E harness fails cleanup because `user.deleteMany()` precedes deletion of project owner references.
- **Canonical matrix finding:** Combined backend E2E harness fails cleanup because `user.deleteMany()` precedes deletion of project owner references.
- **Current status:** `OPEN — IMPLEMENTATION`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/evidence/PHASE-4-BACKEND-E2E-ALL-SILENT-20261129.log` (2 failed / 3 passed suites; 15 failed / 23 passed tests; error `23001`, `projects_owner_id_fkey`); `docs/evidence/PHASE-1-2-FINAL-PHASE1-E2E.log`
- **Release impact:** Authoritative combined gate is red; focused suite passes do not replace it.
- **Root dependency:** Harness reset ordering and a disposable PostgreSQL/Redis runtime. No application defect is established by this evidence.
- **Recommended action:** If authorized later, correct cleanup ordering in Package C so referenced projects are removed/reparented before `user.deleteMany()`, then rerun the full combined command in Package G.
- **Environment/credentials:** Disposable PostgreSQL/Redis runtime; no real SMTP/S3 required; no shared database reset.
- **Owner approval requirement:** No for local verification; yes for any verdict change.
- **Objective closure criteria:** Full combined backend E2E command exits 0 after harness reset ordering is corrected; focused suite passes are retained but do not replace the full run.
- **Independent verification requirement:** Independent reviewer verifies exit 0, preserved assertions and test isolation rather than suppressed cleanup errors.
- **Recommended package:** Package C.

### INFRA-DB-01 (derived)

- **Canonical ID / phase:** `INFRA-DB-01 (derived)` — Phase 1/2/3/4.
- **Original source description:** Derived row; no separate source ID was assigned. Production PostgreSQL runtime and migration status unverified; validated only on disposable databases.
- **Canonical matrix finding:** Production PostgreSQL runtime and migration status unverified; validated only on disposable databases.
- **Current status:** `BLOCKED — ENVIRONMENT`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/evidence/PHASE-1-2-FINAL-PHASE1-MIGRATE-STATUS.log`; `docs/evidence/PHASE-1-2-FINAL-PHASE2-MIGRATE-STATUS.log`; `docs/evidence/PHASE-3-DATABASE-FINAL.log`; `docs/evidence/PHASE-4-REMEDIATION-DATABASE-GATES.log`; `docs/evidence/PHASE-1-3-INHERITED-BLOCKERS-INSPECTION.log` §5
- **Release impact:** Production database state is unverified; disposable migration passes cannot establish release database status.
- **Root dependency:** Explicitly identified release database plus owner/DBA authorization.
- **Recommended action:** If authorized later, verify status read-only or migrate under authorization in Package E; never reset shared/production data.
- **Environment/credentials:** Release PostgreSQL endpoint and controlled credentials; the pre-existing `5432` listener remains untouched unless explicitly authorized.
- **Owner approval requirement:** Yes — database identity, access and operation authorization.
- **Objective closure criteria:** Explicitly identified release database is connected read-only for status verification or migrated under authorization; no shared/production data is reset; evidence attached.
- **Independent verification requirement:** Independent reviewer verifies database identity, migration status and absence of destructive operations.
- **Recommended package:** Package E.

### INFRA-REDIS-01 (derived)

- **Canonical ID / phase:** `INFRA-REDIS-01 (derived)` — Phase 1/3/4.
- **Original source description:** Derived row; no separate source ID was assigned. Production Redis runtime, logical-DB separation and queue/worker connectivity unverified; only disposable Redis stacks exercised.
- **Canonical matrix finding:** Production Redis runtime, logical-DB separation and queue/worker connectivity unverified; only disposable Redis stacks exercised.
- **Current status:** `BLOCKED — ENVIRONMENT`.
- **Current priority:** `P1 — Required functional or verification blocker`.
- **Evidence reference:** `docs/evidence/PHASE-3-ENVIRONMENT-FINAL.log`; `docs/evidence/PHASE-4-REMEDIATION-ENVIRONMENT.log`; `docs/evidence/PHASE-4-REMEDIATION-REPORTS-QUEUE.log`; `docs/evidence/PHASE-1-3-INHERITED-BLOCKERS-INSPECTION.log` §5
- **Release impact:** Production cache/queue/worker separation is unverified; it also constrains `CH-04` runtime evidence.
- **Root dependency:** Production or Docker-backed Redis endpoint and worker runtime.
- **Recommended action:** If authorized later, verify connectivity, cache/queue DB separation and worker/DLQ/admin behavior in Package E; feed supporting evidence to Package D.
- **Environment/credentials:** Production/Docker Redis endpoint and controlled credentials; no value printed.
- **Owner approval requirement:** Yes — infrastructure access and runtime scope.
- **Objective closure criteria:** Production or Docker-backed Redis listener shows connectivity, cache/queue DB separation, worker consumption and DLQ/admin behavior with recorded evidence.
- **Independent verification requirement:** Independent reviewer verifies logical-DB separation, queue consumption and admin/DLQ behavior without destructive operations.
- **Recommended package:** Package E.

### OAS-ARCHIVE-01 (derived)

- **Canonical ID / phase:** `OAS-ARCHIVE-01 (derived)` — Phase 1/2/3.
- **Original source description:** Derived row; no separate source ID was assigned. Archived `docs/api/phase-1-openapi.json`, `phase-2-openapi.json` and `phase-3-openapi.json` each still contain the same nine unresolved response-schema references.
- **Canonical matrix finding:** Archived `docs/api/phase-1-openapi.json`, `phase-2-openapi.json` and `phase-3-openapi.json` each still contain the same nine unresolved response-schema references.
- **Current status:** `OPEN — DOCUMENTATION`.
- **Current priority:** `P2 — Documentation, quality or maintainability`.
- **Evidence reference:** `docs/evidence/PHASE-4-OPENAPI-GATE-20261129.log` lines 30–34; `docs/evidence/PHASE-1-3-INHERITED-BLOCKERS-INSPECTION.log` §6; `docs/evidence/PHASE-1-2-FINAL-OPENAPI-STRUCTURE.log`
- **Release impact:** Archived contract artifacts are unresolved; this is distinct from closed `BLK-04` and clean Phase 4 OpenAPI.
- **Root dependency:** Owner repair/waiver decision and authoritative regenerated contracts if repair is chosen.
- **Recommended action:** Decide in Package A; if repair is authorized, regenerate/replace the three archived snapshots in Package G. Do not alter `BLK-04` history.
- **Environment/credentials:** Local OpenAPI generation/validation only.
- **Owner approval requirement:** Yes — repair authorization or documented waiver.
- **Objective closure criteria:** Archived contract snapshots are regenerated/replaced with zero missing refs, or the release owner explicitly records a scope/waiver decision. Historical BLK-04 closure for fresh generation is preserved.
- **Independent verification requirement:** Independent reviewer scans the three archives for zero missing refs or verifies the precise waiver scope; confirms BLK-04 wording is unchanged.
- **Recommended package:** Package G.

## 6. Approval stop condition

Owner approval of this plan, if given, approves **the plan structure only**. It does not authorize any package A–H, any code/test/schema/migration/dependency/service/environment change, any waiver, any closure, any verdict change, or Phase 5. A separate, explicitly scoped authorization must name the package(s), permitted files/systems, evidence standard and independent verifier.

Until such separate authorization and evidence exist:

- Phase 1 remains `Partially accepted` / `BLOCKED`.
- Phase 2 remains `Accepted on disposable local stack, subject to inherited qualifications` / `BLOCKED`.
- Phase 3 remains `Accepted on disposable local stack with partially verified qualifications` / `BLOCKED`.
- Phase 4 remains `PARTIALLY ACCEPTED` / `BLOCKED` under the 2026-11-29 owner decision.
- Phase 5 remains `NOT AUTHORIZED` / `NOT STARTED`.
- The canonical 36-row matrix remains unchanged.
