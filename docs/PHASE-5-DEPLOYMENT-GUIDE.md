# DelFlow Phase 5 deployment guide — prepared, not deployed

**Guide date:** 2026-11-29 to 2026-11-30  
**Status:** Static preparation only. No image build, container startup, staging deployment, production deployment, DNS change, production secret/data change or destructive migration was performed.  
**Authorization:** Phase 5 implementation was authorized to start; deployment requires a separate owner decision.  
**Evidence:** `docs/evidence/PHASE-5-DOCKER.log`, `PHASE-5-CICD.log`, `PHASE-5-ENVIRONMENT.log`, `PHASE-5-PERFORMANCE.log`.

## 1. Prepared artifacts

| Artifact                                          | Prepared changes                                                                                                                                                  |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docker/backend.Dockerfile`                       | Multi-stage Node 22 Alpine build; non-root `delflow` user; dist/prisma/package copy; API healthcheck against `/api/v1/health/ready`.                              |
| `docker/frontend.Dockerfile`                      | Multi-stage Node 22 Alpine build; Next standalone runtime; non-root user; `/api/health` healthcheck.                                                              |
| `docker-compose.yml`                              | Postgres, Redis, Adminer, backend, worker and frontend; health-gated dependencies; readiness healthcheck; persistent volumes; mandatory download-token secret.    |
| `.dockerignore`                                   | Excludes `node_modules`, build output, coverage/test reports, docs, Git metadata, `.env*` except `.env.example`, logs and TypeScript build info.                  |
| `.github/workflows/ci.yml`                        | Postgres/Redis services, install, Prisma validation, OpenAPI generation, lint, typecheck, backend tests, 80% service coverage and build.                          |
| `.github/workflows/cd.yml`                        | Staging and production gates both fail closed; production is `workflow_dispatch` only and requires an explicit approval token plus GitHub environment protection. |
| `frontend/next.config.ts`                         | Standalone output only when `NEXT_STANDALONE=true`; frontend security headers; `poweredByHeader: false`.                                                          |
| `backend/src/modules/health/health.controller.ts` | New readiness endpoint with raw JSON and `503` on degraded dependencies.                                                                                          |

## 2. Unverified runtime capabilities

Docker CLI and Compose are unavailable, so the following are explicitly `BLOCKED — ENVIRONMENT`:

- `docker compose config` validation.
- Image builds for backend and frontend.
- Container startup, healthcheck observation and readiness behavior.
- Runtime verification of non-root users, signal handling and production-only dependency pruning.
- `pnpm deploy --prod` in the container build: earlier read-only probes failed with `ERR_PNPM_DEPLOY_NONINJECTED_WORKSPACE`, and `--legacy` failed with a Windows absolute symlink `ENOENT`. No workspace dependency or lockfile change was made to work around it.

The backend runtime still copies the full workspace `node_modules`. This is a static residual risk and does not close `BLK-10`.

## 3. Local disposable deployment procedure (requires Docker)

This procedure is documentation for a future authorized disposable environment; it was not executed.

1. Verify Docker and Compose are installed and that all intended ports are free.
2. Confirm the database target is disposable. Do not use the unidentified listener on port 5432.
3. Create an untracked `.env` from `.env.example` with local-only values. Set `STORAGE_DOWNLOAD_TOKEN_SECRET`; Compose refuses to start without it.
4. Run `pnpm.cmd install --frozen-lockfile` from `E:\DelFlow`.
5. Run `pnpm.cmd --filter @delflow/backend db:generate` and `pnpm.cmd --filter @delflow/backend db:migrate` only against the disposable database. Applied migrations are forward-only and are never edited.
6. Run `docker compose config`, then `docker compose up -d --build`.
7. Wait for Postgres, Redis, backend, worker and frontend to report healthy.
8. Verify `GET /api/v1/health`, `GET /api/v1/health/ready`, `/api/health` and `/api/health/ready`.
9. Run the disposable E2E and load tests only after readiness is green. Do not treat mocked SMTP/S3 or development mail as production verification.
10. Preserve logs and evidence; stop the disposable stack without deleting persistent production data.

## 4. CI/CD verification status

Local/static checks passed:

- Workflow YAML parsed and formatted cleanly using Prettier (`YAML_PARSE_EXIT=0`).
- `prisma validate` passed with a non-secret placeholder `DATABASE_URL`.
- `openapi:generate` passed to a temporary output; the document contains 52 paths, 85 schemas and 0 missing schema references.

Hosted checks are unavailable:

- `E:\DelFlow` is not a Git repository; no commit, branch, push, PR, review or signed artifact exists.
- `GITHUB_TOKEN` is unset/empty, so no workflow run, environment approval or deployment can be verified.
- No staging or production target/credential is configured.

## 5. Production gate model

`cd.yml` deliberately contains no deployment commands:

- `staging-gate` runs on `main`, uses the `staging` environment and exits `1` whether or not `STAGING_DEPLOY_TARGET` is present.
- `production-gate` requires `workflow_dispatch`, uses the `production` environment, requires `inputs.production_approval == DEPLOY-PHASE5-APPROVED`, and then exits `1` because no deployment actions are defined.
- This fail-closed design cannot be misread as a successful deployment. The dispatch token is a gate label, not a production credential.

Production release additionally requires resolution of the inherited blockers and owner decisions listed in `PHASE-5-ACCEPTANCE-REPORT.md`, including canonical Phase 1–3 gates, Phase 4 owner decision follow-through, Docker runtime verification, p95 evidence, real SMTP/S3 behavior, TLS/reverse-proxy evidence, Git history/review/signing and the eight inherited formatting failures.

## 6. Rollback and data safety

- No migration was edited, reset, dropped or truncated. Do not perform destructive rollback against a shared database.
- Use forward-only compensating migrations for schema changes, approved by the owner.
- Preserve structured logs, request IDs and dead-letter metadata before restarting or replaying jobs.
- Do not flush shared Redis, delete object storage or alter production secrets as a rollback shortcut.
- If a deployment is later authorized, use the existing health/readiness endpoints as rollout gates and keep worker/API image versions aligned.

## 7. Deployment verdict

| Decision                      | Status                      |
| ----------------------------- | --------------------------- |
| Static deployment preparation | `PARTIALLY ACCEPTED`        |
| Image/container runtime proof | `BLOCKED — ENVIRONMENT`     |
| Hosted CI/CD execution        | `BLOCKED — ENVIRONMENT`     |
| Staging deployment            | `NOT PERFORMED` / `BLOCKED` |
| Production deployment         | `NOT PERFORMED` / `BLOCKED` |
| Overall Phase 5 release       | `BLOCKED`                   |

This guide is preparation evidence only. It does not authorize or claim deployment.
