# DelFlow Phase 1–3 inherited release-blocker remediation roadmap

**Assessment date:** 2026-11-29  
**Nature:** dependency-aware planning only. No work package in this document is authorized or started.  
**Phase 5:** not started and not authorized. Phase 5 must not be used to resolve any Phase 1–3 blocker.  
**Historical verdict rule:** no implementation or release verdict changes until new independently verified evidence exists and the owner explicitly authorizes the change.

## 1. Recommended sequence

The smallest safe sequence is:

1. **Package A — owner decisions and contract clarifications.**
2. **Package B — Phase 1 security, documentation and API contract closure**, and **Package C — Phase 2 integration and access-control verification**, and the local portions of **Package D — Phase 3 qualifications**. These may proceed in parallel after A because they address different modules, but their fixes must not be bundled into one broad implementation phase.
3. **Package E — Docker/PostgreSQL/Redis/TLS environment readiness** and **Package F — SMTP/S3 external integration readiness**. These may proceed in parallel after the relevant A decisions and credential provisioning. Package D’s real-SMTP portions wait for F.
4. **Package G — combined E2E, OpenAPI and formatting verification**, only after B/C/D closures and E/F evidence are available.
5. **Package H — independent re-audit and release decision**, last.

Why this order:

- APV-01, APV-02 and APV-03 determine whether literal SRS mechanisms must be implemented or equivalent mechanisms accepted. Implementing before those decisions risks rework and would imply a decision the owner has not made.
- The Phase 3 interpretation decisions for `SCH-02` and `DASH-03`, plus the closure standard for `CH-04`/`CH-05`, determine what evidence must be produced.
- Local harness, documentation, contract and functional verification can proceed without external providers. Environment and provider packages need infrastructure or credentials and must not be simulated as production evidence.
- Combined gates are meaningful only after individual closures; otherwise the same failure is repeatedly re-run without a fix.
- Only an independent re-audit can support a later verdict change, and only the owner can authorize that change.

Work separation:

| Category                                           | Packages / tasks                                                                                                            |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Locally possible without external credentials      | A; B; C; D local semantics, activity ordering and DLQ-handler logic; G OpenAPI/format work subject to owner scope decisions |
| Requires Docker/Compose or production-like runtime | E; production-like portions of C/D/G                                                                                        |
| Requires real SMTP/S3 credentials                  | F; `BLK-13`, `BLK-14`, `CH-05`, real SMTP failure path of `CH-04`, Phase 4 `RPT-11` context                                 |
| Requires explicit owner decision                   | A; B implementation-vs-acceptance path; D interpretations; E/F acceptance; G waivers; H release decision                    |
| Requires independent audit                         | H, and any attempt to upgrade a historical implementation verdict                                                           |

## 2. Package A — owner decisions and contract clarifications

**Scope:** record explicit, dated owner decisions for all pending approval items. No code, test, schema or environment change is included.

**Exact blocker IDs:** `BLK-17` / `APV-02`, `BLK-18` / `APV-03`, `BLK-22` / `APV-01`, `BLK-10` / `APV-07`, `BLK-11` / `APV-08`, `BLK-12` / `APV-09`, `BLK-13` / `APV-10`, `BLK-14` / `APV-11`, `BLK-15` / `APV-12`, `BLK-23` / `APV-14`, `BLK-24` / `APV-15`, `DOC-01` / `F-01`, `DOC-02` / `F-03`, `DOC-03`, `REL-P1-AUDIT-01`, `OAS-ARCHIVE-01`, `SCH-02`, `DASH-03`, `CH-04`, `CH-05`.

**Dependencies:** owner availability only. No implementation dependency.

**Proposed work:**

- Decide whether to accept the consistent response envelope or require the raw §6.1 login shape (`APV-01`).
- Decide whether to accept safe Prisma selects or require literal `@Exclude()` (`APV-02`).
- Decide whether to accept the Redis-backed `RateLimitGuard` or require `@nestjs/throttler` (`APV-03`).
- Decide whether environment items are evidenced or explicitly accepted in their current state (`APV-07`–`APV-12`).
- Decide whether to waive the eight inherited formatting failures or authorize a Phase 3 owner to format them (`APV-14`).
- Decide whether Phase 3 qualifications are closed with evidence or excluded from release scope (`APV-15`).
- Accept or reject the documented Phase 1 SRS phase-mapping interpretation for `DOC-01` / `F-01`; decide whether `DOC-02` / `F-03` is closed by an approved equivalent mapping or requires the named files; decide whether `DOC-03` and the umbrella `REL-P1-AUDIT-01` are closed by re-audit. Do not invent a missing SRS requirement.
- Decide whether archived Phase 1–3 OpenAPI snapshots must be repaired or waived.

**Required evidence:** a new, dated owner-decision record that names each APV/finding, the exact decision, rationale and any required retest. No approval may be inferred from silence.

**Acceptance criteria:** every listed ID has an explicit decision; the three historical owner decisions APV-01/APV-02/APV-03 remain `PENDING` until the owner records otherwise; no historical verdict is silently changed.

**Risks:** late decisions may invalidate work performed in B–G; choosing literal mechanisms increases retest scope.

**Owner approval required:** yes — this package is the decision itself.

## 3. Package B — Phase 1 security, documentation and API contract closure

**Scope:** close the chosen Phase 1 strict-mechanism, documentation and contract gaps recorded by Package A.

**Exact blocker IDs:** `BLK-17`, `BLK-18`, `BLK-22`, `DOC-01` / `F-01`, `DOC-02` / `F-03`, `DOC-03`, `REL-P1-AUDIT-01`; regression dependency on `BLK-01`, `BLK-02`, `BLK-03`, `BLK-04`, `BLK-16`, `BLK-19`, `BLK-20`, `BLK-21`.

**Dependencies:** Package A decisions; local disposable PostgreSQL/Redis stack; independent verification before any verdict change.

**Proposed work:**

- If the owner requires literal mechanisms, implement `@Exclude()` output shaping, `@nestjs/throttler` backed by Redis, and/or the raw §6.1 login response, then update DTO/contract/browser assertions.
- If the owner accepts equivalents, record the acceptance without code change and preserve the existing verified controls.
- Complete the SRS phase-mapping documentation for `DOC-01` / `F-01` using the hash-verified SRS extract only; create the owner-approved equivalent mapping or named files for `DOC-02` / `F-03`; re-check `DOC-03` and the inherited audit umbrella after those closures.
- Re-run affected Phase 1 unit, integration, security, browser and OpenAPI gates.

**Required evidence:** targeted and full unit/E2E/browser logs, OpenAPI generation/structure validation, security review addendum, and no-secret disclosure check.

**Acceptance criteria:** each item’s Package A closure criteria are met; no regression in RBAC, token handling, CSRF, audit correlation or dependency posture; evidence is independently reviewed.

**Risks:** raw login response could alter BFF/frontend consumers; throttler substitution could change fail-closed behavior; decorator-based shaping could leak fields if allow-lists are weakened.

**Owner approval required:** yes for the decision path; no separate approval for executing a decision already recorded.

## 4. Package C — Phase 2 integration and access-control verification

**Scope:** close the combined E2E harness failure and reconfirm Phase 2 accepted capabilities on a disposable stack. Do not reopen defects already recorded as `CLOSED — VERIFIED` unless regression evidence appears.

**Exact blocker IDs:** `E2E-COMBINED-01`; verification dependency on `BLK-05`, `BLK-06`, `BLK-07`, `BLK-08`, `BLK-09`; environmental dependency on `INFRA-DB-01`, `INFRA-REDIS-01`.

**Dependencies:** local disposable PostgreSQL/Redis runtime; no SMTP/S3 credentials required for the core harness fix.

**Proposed work:**

- Correct harness cleanup ordering so referenced projects are removed or reparented before `user.deleteMany()`.
- Re-run the full combined backend E2E command and retain the previously passing focused suites.
- Reconfirm project/member/task/comment/attachment authorization, archived-project behavior, assignee error status and migration status.
- Preserve the Phase 2 documented project-deletion interpretation; do not silently resolve the SRS/master-prompt conflict.

**Required evidence:** full combined backend E2E log with exit 0; Phase 2 integration/security/browser logs; migration status log; no destructive operation against shared data.

**Acceptance criteria:** `2 failed / 3 passed` becomes all suites passing; `15 failed / 23 passed` is resolved without weakening assertions; all previously closed Phase 2 findings remain closed.

**Risks:** a harness-only change can mask state leakage if cleanup is simply deleted; verify isolation rather than suppressing the foreign-key error.

**Owner approval required:** no for local verification, yes if any historical verdict is to be changed.

## 5. Package D — Phase 3 notification, digest, activity and dashboard qualifications

**Scope:** close or explicitly exclude `CH-04`, `CH-05`, `SCH-02`, `DASH-03` and the umbrella `BLK-24`. Review Phase 4 RPT-10 evidence as supporting, not conclusive, material.

**Exact blocker IDs:** `CH-04`, `CH-05`, `SCH-02`, `DASH-03`, `BLK-24`.

**Dependencies:** Package A interpretations; Package E runtime for production-like queue verification; Package F for real SMTP delivery and SMTP failure-to-DLQ behavior; Phase 3 owner acceptance.

**Proposed work:**

- `CH-04`: verify named DLQ transport, real failure-to-DLQ behavior, redaction, admin gate and replay; account for the Phase 4 stable-DLQ-ID/replay-ordering fixes without treating them as Phase 3 owner acceptance.
- `CH-05`: verify real SMTP provider response handling, bounce/timeout behavior and delivery records using actual credentials in a controlled environment.
- `SCH-02`: either implement the SRS §13.7 per-user open/overdue daily digest with timezone-aware boundaries, or record the owner-approved interpretation.
- `DASH-03`: either order recent projects by independently established activity evidence, or record the owner-approved interpretation.
- Re-run Phase 3 unit, integration, browser, security and audit-durability gates.

**Required evidence:** scheduler/digest semantics proof, activity-ordering proof, DLQ and replay logs, real SMTP logs, membership/recipient isolation checks, browser assertions and Phase 3 owner closure record.

**Acceptance criteria:** each qualification is individually closed with evidence or explicitly excluded; BLK-24 is no longer `PARTIALLY VERIFIED` only after its components are resolved.

**Risks:** new implementation may require tests or schema changes; real SMTP side effects must be controlled; Phase 4 evidence alone cannot close a Phase 3 qualification.

**Owner approval required:** yes — Phase 3 owner and release owner.

## 6. Package E — Docker/PostgreSQL/Redis/TLS environment readiness

**Scope:** provide production-like runtime evidence for Compose, images, databases, queues, TLS transport and performance.

**Exact blocker IDs:** `BLK-10`, `BLK-11`, `BLK-12`, `INFRA-DB-01`, `INFRA-REDIS-01`.

**Dependencies:** Docker-capable host; DevOps/release owner; ingress/certificate configuration; approved load-test plan. No SMTP/S3 credentials needed for this package.

**Proposed work:**

- Install/enable Docker and Docker Compose in an authorized environment; validate `docker compose config`, stack startup, health checks, volumes and production image runtime.
- Identify the release PostgreSQL database and verify migration status without destructive operations.
- Identify the production Redis endpoint and verify cache/queue DB separation, worker connectivity and DLQ/admin behavior.
- Configure production TLS termination and reverse proxy; verify HTTP redirect, certificate validity and request flow.
- Run approved load tests and attach raw p95 results for representative reads and writes.

**Required evidence:** Compose config/up logs, health-check logs, image runtime logs, migration status log, Redis connectivity/separation logs, TLS/proxy evidence, raw load-test report.

**Acceptance criteria:** each item has recorded evidence in a non-disposable production-like environment; the pre-existing `5432` listener remains untouched unless explicitly authorized; no simulated runtime is presented as production.

**Risks:** environment provisioning may be outside the project’s control; load-test variance needs agreed thresholds; TLS credentials must not be exposed.

**Owner approval required:** yes for environment access and any explicit acceptance of local-only posture.

## 7. Package F — SMTP and S3 external integration readiness

**Scope:** configure and verify real provider integrations without exposing secret values.

**Exact blocker IDs:** `BLK-13`, `BLK-14`; closure dependency for `CH-05`, real SMTP path of `CH-04`, and Phase 4 context `RPT-11`.

**Dependencies:** real SMTP and S3-compatible provider credentials; Package A acceptance decisions; preferably Package E runtime.

**Proposed work:**

- Configure SMTP host/port/user/password/from in a controlled environment and verify real send, provider response, bounce/timeout handling and failure-to-DLQ behavior.
- Configure an S3-compatible endpoint/bucket/region/credentials and verify upload/download/delete/signed URL behavior.
- Retain local development inbox and disk driver evidence only as local verification, never as provider evidence.

**Required evidence:** provider-verified delivery and storage logs, failure-path logs, credential-presence checks by variable name only, and a no-secret-disclosure statement.

**Acceptance criteria:** real provider results are recorded; no secret value appears in logs/reports; `BLK-13`, `BLK-14` and `CH-05` closure criteria are met where applicable.

**Risks:** external side effects, provider rate limits, credential handling; use controlled recipients and disposable objects only.

**Owner approval required:** yes — provider provisioning and any residual risk acceptance.

## 8. Package G — combined E2E, OpenAPI and formatting verification

**Scope:** run consolidated release gates after individual packages close, and resolve the inherited documentation/format artifacts.

**Exact blocker IDs:** `E2E-COMBINED-01`, `OAS-ARCHIVE-01`, `BLK-23`; regression dependencies on all B/C/D closures and E/F evidence.

**Dependencies:** Package A waiver/repair decisions; B/C/D closures; E/F runtime; authorization to format Phase 3 files if chosen.

**Proposed work:**

- Re-run the full combined backend E2E suite.
- Regenerate or replace archived Phase 1–3 OpenAPI snapshots, or apply the recorded owner waiver.
- Format the eight inherited files, or apply the recorded owner waiver; do not modify them without authorization.
- Re-run root lint/typecheck/build/tests and affected browser suites.

**Required evidence:** full E2E log with exit 0; OpenAPI scans showing zero missing refs for release contracts or explicit waiver; Prettier exit 0 or explicit waiver; consolidated gate log.

**Acceptance criteria:** no red gate remains unless explicitly waived by the owner; historical Phase 3 reports and raw audit JSON remain preserved byte-for-byte unless their owner authorizes formatting.

**Risks:** formatting historical evidence changes preservation semantics; archived-contract repair may conflict with historical closure wording; require Package A decisions first.

**Owner approval required:** yes for waivers, Phase 3 formatting and any verdict implication.

## 9. Package H — independent re-audit and release decision

**Scope:** independently re-verify all closures and place a final release decision before the owner.

**Exact blocker IDs:** all open, partially verified and pending-decision rows in `docs/PHASE-1-3-RELEASE-READINESS-MATRIX.md`.

**Dependencies:** completion of A–G with complete evidence; no Phase 5 work.

**Proposed work:**

- Independent auditor re-checks each finding against source documents, evidence and current state.
- Produce a new independent audit report; do not rewrite historical audits.
- Present a consolidated release recommendation to the owner.
- Owner explicitly records any verdict change; otherwise existing verdicts remain unchanged.

**Required evidence:** new independent audit report, updated traceability only if authorized, owner release decision record.

**Acceptance criteria:** each finding is independently closed, explicitly accepted or explicitly excluded; release remains `BLOCKED` until the owner says otherwise; no production-readiness claim is made without evidence.

**Risks:** re-audit may identify regressions; owner may retain the release block; cost/time depends on E/F provisioning.

**Owner approval required:** yes — final release decision.

## 10. Planning limits

- This roadmap does not authorize any code, test, schema, migration, dependency, service, environment or documentation change beyond assessment planning.
- It does not alter Phase 1, Phase 2, Phase 3, Phase 4 or Phase 5 records.
- It does not classify a finding as closed merely because a later phase added related functionality.
- It does not treat disposable databases, mocks, simulated SMTP or local tests as production infrastructure evidence.
- It does not recommend Phase 5 as a resolution path.
