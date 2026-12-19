# Phase 1/2 remediation database verification index — 2026-11-29

## Scope and safety

All verification used a **fresh disposable PostgreSQL cluster** at `127.0.0.1:55435` with superuser-equivalent local role `delflow`. The listener on port `5432` was not inspected or touched. No shared, development, staging or production database was reset, dropped, truncated, overwritten, or used as a migration target. Only newly created disposable databases were used:

| Database                                  | Purpose                                                                                                                      |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `delflow_verify_timestamps_20261129`      | Fresh full-schema migration deploy, status, timestamp/index catalog verification                                             |
| `delflow_verify_preservation_20261129`    | Pre-existing naive values, forward migration, byte-for-byte value preservation, query plans, soft-delete/restore, uniqueness |
| `delflow_verify_phase1_full_e2e_20261129` | Fresh Phase 1 backend E2E                                                                                                    |
| `delflow_verify_phase2_e2e_20261129`      | Fresh Phase 2 backend E2E                                                                                                    |
| `delflow_verify_browser_20261129`         | Initial browser verification stack                                                                                           |
| `delflow_verify_browser_retry_20261129`   | Final authoritative browser verification stack                                                                               |

Server timezone was `Asia/Karachi`; migration sessions set `SET TIME ZONE 'UTC'`. Instants are stored as UTC `timestamptz`; `tasks.due_date` remains a calendar `date`; IANA timezone preferences remain strings. No local wall-clock value was substituted for an instant.

## Evidence index

| Evidence file                                                                                                       | Command / operation                                                                                                                               | Exit / result                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PHASE-1-2-REMEDIATION-DB-TARGET-INSPECTION-20261129.log`                                                           | Inspect disposable cluster timezone/current user; create `delflow_verify_timestamps_20261129`                                                     | `INSPECT_EXIT=0`, `CREATE_EXIT=0`; server `Asia/Karachi`                                                                                                                 |
| `PHASE-1-2-REMEDIATION-PRISMA-VALIDATE-20261129.log`                                                                | `pnpm.cmd --filter @delflow/backend exec prisma validate`                                                                                         | `EXIT=0`; schema valid                                                                                                                                                   |
| `PHASE-1-2-REMEDIATION-PRISMA-GENERATE-20261129.log`                                                                | `pnpm.cmd --filter @delflow/backend db:generate`                                                                                                  | `EXIT=0`; Prisma Client v6.19.3 generated                                                                                                                                |
| `PHASE-1-2-REMEDIATION-PRISMA-MIGRATE-DEPLOY-20261129.log`                                                          | `pnpm.cmd --filter @delflow/backend db:migrate` on fresh `delflow_verify_timestamps_20261129`                                                     | `EXIT=0`; 7 migrations applied, including the new forward migration                                                                                                      |
| `PHASE-1-2-REMEDIATION-DB-PRESERVATION-20261129.log`                                                                | Deploy original six migrations, insert known naive values, deploy the new forward migration, re-read under `SET TIME ZONE 'UTC'`                  | Pre/post values byte-for-byte identical; `tasks.due_date` remains `2026-01-05`; `POST_MIGRATION_DEPLOY_EXIT=0`, `POST_VALUES_EXIT=0`                                     |
| `PHASE-1-2-REMEDIATION-DB-CATALOG-PLANS-BEHAVIOR-20261129.log`                                                      | `prisma migrate status`; catalog query for `timestamp without time zone`, `tasks.due_date`, and six partial indexes; soft-delete/restore behavior | `MIGRATE_STATUS_EXIT=0`; schema up to date; zero `timestamp without time zone` columns; `tasks.due_date` is `date`; six predicates present; `SOFT_DELETE_RESTORE_EXIT=0` |
| `PHASE-1-2-REMEDIATION-DB-INDEX-PLANS-20261129.log`                                                                 | Six `EXPLAIN` statements after bulk insert with `enable_seqscan=off` to prove each new index is usable                                            | `EXIT=0`; all six plans reference the named partial index                                                                                                                |
| `PHASE-1-2-REMEDIATION-DB-UNIQUENESS-20261129.log`                                                                  | Duplicate email insert                                                                                                                            | `EXIT=1` as expected; PostgreSQL `23505` on `users_email_key`                                                                                                            |
| `PHASE-1-2-REMEDIATION-PHASE1-FULL-E2E-DB-SETUP-20261129.log`, `PHASE-1-2-REMEDIATION-PHASE1-FULL-E2E-20261129.log` | Fresh Phase 1 DB setup and 15/15 backend E2E                                                                                                      | `EXIT=0`; 15 passed                                                                                                                                                      |
| `PHASE-1-2-REMEDIATION-E2E-DB-SETUP-20261129.log`, `PHASE-1-2-REMEDIATION-PHASE2-E2E-20261129.log`                  | Fresh Phase 2 DB setup and 17/17 backend E2E                                                                                                      | `EXIT=0`; 17 passed                                                                                                                                                      |
| `PHASE-1-2-REMEDIATION-BROWSER-RETRY-DB-SETUP-20261129.log`                                                         | Fresh browser DB creation, `db:migrate`, `db:seed`, `bootstrap:admin`, non-destructive browser user inserts, disposable Redis flush               | All recorded exits `0`                                                                                                                                                   |
| `PHASE-1-2-REMEDIATION-BROWSER-RUNTIME-HEALTH-20261129.log`                                                         | API and BFF health checks against the fresh browser stack                                                                                         | Both `HTTP_STATUS=200`; database, Redis and queue `up`                                                                                                                   |
| `PHASE-1-2-REMEDIATION-PLAYWRIGHT-RETRY-20261129.log`                                                               | Full 24-test browser suite on the fresh browser DB                                                                                                | `EXIT=0`; 24 passed                                                                                                                                                      |

## Verified index targets

| Table              | Index                                     | Predicate                                               |
| ------------------ | ----------------------------------------- | ------------------------------------------------------- |
| `users`            | `users_deleted_at_is_null_idx`            | `deleted_at IS NULL`                                    |
| `users`            | `users_is_active_deleted_at_is_null_idx`  | `deleted_at IS NULL` with `(is_active, deleted_at)` key |
| `projects`         | `projects_deleted_at_is_null_idx`         | `deleted_at IS NULL`                                    |
| `tasks`            | `tasks_deleted_at_is_null_idx`            | `deleted_at IS NULL`                                    |
| `task_comments`    | `task_comments_deleted_at_is_null_idx`    | `deleted_at IS NULL`                                    |
| `task_attachments` | `task_attachments_deleted_at_is_null_idx` | `deleted_at IS NULL`                                    |

Plain indexes, foreign keys, constraints and the unique email constraint were retained. No blanket index conversion was performed, and no existing migration history was rewritten.

## Interpretation notes

- The default-planner section of `PHASE-1-2-REMEDIATION-DB-CATALOG-PLANS-BEHAVIOR-20261129.log` chose sequential scans on small verification tables; it is retained for transparency. The separate forced-planner log verifies that each new partial index is valid and usable: four bitmap index scans and two index-only scans name the intended index.
- The duplicate-insert attempt inside `...DB-CATALOG-PLANS-BEHAVIOR-20261129.log` first failed on a deliberately omitted `updated_at` value; that failed probe was retained. The corrected uniqueness probe in `...DB-UNIQUENESS-20261129.log` produced the expected `23505` unique violation on `users_email_key`.
- The combined one-database E2E run `PHASE-1-2-REMEDIATION-E2E-20261129.log` failed because Phase 1's harness `user.deleteMany()` encountered Phase 2 FK rows. That log is retained. The authoritative reruns use separate fresh databases and pass 15/15 and 17/17 respectively.
- The first browser run `PHASE-1-2-REMEDIATION-PLAYWRIGHT-20261129.log` failed 5/24 because the long single-worker suite exceeded the disposable API rate limit. The final run uses a fresh DB, fresh Redis state, fresh worker, and a disposable-only elevated rate limit (`RATE_LIMIT_LIMIT=10000`, `RATE_LIMIT_DEV_MULTIPLIER=100`); it passes 24/24. Production rate-limit defaults were not changed.

## Data-preservation confirmation

The preservation test inserted instants that were ambiguous under a non-UTC session, applied the forward migration, and re-read them under `SET TIME ZONE 'UTC'`. The values were unchanged:

- `users.created_at`, `users.updated_at`: `2026-01-01 00:00:00.123000`
- `users.last_login_at`: `2026-01-02 03:04:05.678000`
- `tasks.created_at`, `tasks.updated_at`: `2026-01-01 00:00:00.123000`
- `tasks.completed_at`: `2026-01-01 02:00:00.456000`
- `tasks.due_date`: `2026-01-05`

No production or user-owned database was involved.
