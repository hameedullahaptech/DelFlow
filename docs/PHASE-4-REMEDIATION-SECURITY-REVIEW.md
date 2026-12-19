# DelFlow Phase 4 — Remediation Security Review

**Date:** 2026-11-29  
**Scope:** security impact of the Phase 4 independent-audit remediation only. Phase 5 remains unstarted.  
**Preservation:** the independent audit and historical Phase 1/2/3 verdicts were not changed. No secret value was printed in code, logs, evidence or this review.

## 0. Owner closure decision (2026-11-29)

**Decision date:** 2026-11-29  
**Decision owner:** project owner

| Decision                                 | Final status         |
| ---------------------------------------- | -------------------- |
| Phase 4 implementation after remediation | `PARTIALLY ACCEPTED` |
| Phase 4 release                          | `BLOCKED`            |
| Phase 5 authorization                    | `NOT AUTHORIZED`     |

The owner accepted the bounded in-scope security result only. No verified, unfixed failure remains in the two confirmed defect areas or the focused RPT-06/RPT-10 path, but the release, infrastructure and external-provider qualifications below remain unchanged. Phase 5 was not started and is not authorized.

## 1. Security decision table

| Control / finding                                 | Before remediation              | After remediation evidence                                                                                                      | Status                        |
| ------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Search whitespace-only `q`                        | `FAILED`                        | DTO trim plus service guard before cache/provider; whitespace-only input returns `400` and creates no cache entry               | PASS                          |
| Search parameterized SQL and injection input      | `VERIFIED`                      | Prisma parameterized SQL unchanged; injection and multi-word cases asserted in focused unit/integration tests                   | PASS                          |
| Search membership scoping and user cache identity | `VERIFIED`                      | Membership prefilter, user-scoped hash identity and 30-second TTL unchanged; distinct-user cache identity asserted              | PASS                          |
| Settings System tab UI gating                     | `FAILED`                        | Tab and system query require `settings:read`; update-only/permission-less users send no system GET; read-only panel cannot save | PASS                          |
| Backend GET/PATCH system RBAC                     | independently enforced          | Matrix asserted: none `403/403`, read `200/403`, update `403/200`, both `200/200`, admin GET `200`                              | PASS                          |
| Cross-user `/settings/me` access                  | not asserted                    | User A cannot read or alter User B's scoped settings; unauthenticated PATCH negatives asserted                                  | PASS                          |
| Requester-only export status/download             | `VERIFIED`                      | Browser second-user journey `404` plus backend owner-filter assertions remain intact                                            | PASS                          |
| DLQ admin gate and redaction                      | runtime gap                     | Admin `200`, non-admin `403`, bounded error/payload, secret excluded from inspection view                                       | PASS                          |
| DLQ/replay idempotency                            | runtime gap                     | Stable underscore DLQ job ID; duplicate replay returns `retried:false`; replay audit persists; report replay rejected `400`     | PASS                          |
| RPT-11 real S3/SMTP                               | `BLOCKED — EXTERNAL DEPENDENCY` | No endpoint/credentials configured; local storage and development mail only                                                     | BLOCKED — EXTERNAL DEPENDENCY |
| Container/TLS/reverse-proxy runtime               | `BLOCKED — ENVIRONMENT`         | Docker/Compose unavailable                                                                                                      | BLOCKED — ENVIRONMENT         |
| Git review/signing state                          | `BLOCKED — ENVIRONMENT`         | Not a Git repository; no commit, push, PR, review or signature                                                                  | BLOCKED — ENVIRONMENT         |

## 2. Search validation security analysis

The API boundary now normalizes `q` before validation. A string containing only spaces, tabs or newlines is transformed to an empty string and rejected by `@MinLength(1)`. The service-level guard is deliberately placed before `ProjectAccess.assertMember`, cache-key construction, cache reads, provider calls and cache writes, so an invalid query cannot cause authorization work, database work or cache pollution.

The remediation does not weaken other search controls:

- Multi-word input is preserved; only surrounding whitespace and internal whitespace runs are normalized for the cache identity and full-text query.
- The 200-character maximum, bounded `page`/`limit`, and `task|project|comment` type constraint remain enforced.
- Provider SQL remains parameterized through Prisma; injection-focused tests still return no unauthorized rows.
- Cache keys remain user-scoped under the `search:` prefix with a 30-second TTL, and invalid input never reaches the cache.
- Membership joins and project access checks remain in force for scoped search.

Evidence: `docs/evidence/PHASE-4-REMEDIATION-SEARCH.log`.

## 3. Settings RBAC and UI gating security analysis

The System tab is no longer an optimistic UI affordance. Visibility and the system settings query are both gated on `settings:read`, matching the backend GET requirement. Editability is separately gated on `settings:update`, matching the backend PATCH requirement.

| Permissions            | UI result                             | Backend GET `/settings/system` | Backend PATCH `/settings/system` |
| ---------------------- | ------------------------------------- | ------------------------------ | -------------------------------- |
| none                   | System tab hidden; no system GET sent | `403`                          | `403`                            |
| `settings:read`        | System tab visible and read-only      | `200`                          | `403`                            |
| `settings:update` only | System tab hidden; no system GET sent | `403`                          | `200` (direct API authorization) |
| both                   | System tab visible and editable       | `200`                          | `200`                            |

This preserves independent backend enforcement: hiding the tab is a usability/security-alignment fix, not a replacement for server-side authorization. User settings remain editable without system permissions and remain isolated between accounts. Unauthenticated reads/writes and cross-user access were asserted as negatives.

Evidence: `docs/evidence/PHASE-4-REMEDIATION-SETTINGS.log`.

## 4. RPT-06 / RPT-10 focused runtime analysis

The focused verification used the disposable PostgreSQL/Redis stack, a separate API process, a separate frontend process and a separate worker process. No secret was printed.

- RPT-06: enqueue returned `202` with a durable `waiting` mirror; the separate worker consumed the `reports` job and moved it to `completed`; a local artifact existed; `report_ready` notification persisted; the requester downloaded the file; status remained durable and requester-scoped.
- RPT-10: a failed email job reached terminal failure and produced a real named DLQ entry. DLQ inspection is admin-gated and excludes replay payload/secret values. First replay was accepted and audited; duplicate replay was idempotent. Report-queue replay remained rejected as unsafe.
- The DLQ stable-ID change prevents BullMQ from rejecting IDs containing `:`. The replay ordering change prevents a duplicate request from failing after the first replay updates stored status.
- No new dependency, schema change or shared-service change was introduced by these fixes.

Evidence: `docs/evidence/PHASE-4-REMEDIATION-REPORTS-QUEUE.log` and `docs/evidence/PHASE-4-REMEDIATION-DLQ-UNIT.log`.

## 5. Residual risk and final security position

No verified, unfixed security failure remains in the two confirmed defect areas or in the focused RPT-06/RPT-10 runtime path. However, this is a bounded disposable-stack conclusion, not production assurance.

Residual risks inherited from the independent audit remain:

- Real S3-compatible storage and real SMTP delivery are unverified; RPT-11 stays `BLOCKED — EXTERNAL DEPENDENCY`.
- Container/TLS/reverse-proxy runtime is unverified; Docker/Compose is unavailable.
- Cross-process cache invalidation relies on the 30-second TTL when writes occur outside the API process.
- No `EXPLAIN` plan, provider-swap test, warm-cache → revocation regression, explicit guessed-ID Search assertions, SRS §17 old/new audit snapshots or enforced frontend coverage thresholds were added because they are outside the strict remediation scope.
- The full combined backend E2E, inherited formatting failures and inherited OpenAPI reference gaps are unchanged.

**Final security position:** the in-scope remediation is complete and no secret was exposed; release remains `BLOCKED`, and Phase 5 is not started and not authorized.
