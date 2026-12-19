# DelFlow Phase 5 operations runbook — hardening

**Runbook date:** 2026-11-29 to 2026-11-30  
**Status:** Prepared from static evidence. Containers, production services and external providers were **not** started or contacted.  
**Audience:** owner/operator with authorized access to a disposable environment.  
**Authorization boundary:** no production deployment, DNS change, production secret/data change, destructive migration, Git commit/push or external provisioning is authorized by this runbook.  
**Evidence:** `docs/evidence/PHASE-5-ENVIRONMENT.log`, `PHASE-5-DOCKER.log`, `PHASE-5-STATIC-GATES.log`, `PHASE-5-COVERAGE.log`, `PHASE-5-CICD.log`.

## 1. Current environment facts

| Capability                     | Recorded state                                                                         |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| OS / Node / pnpm               | Windows; Node `v26.13.1`; pnpm `10.34.9` (`pnpm.cmd` must be used on Windows).         |
| Docker / Compose CLI           | `False` / `False` — image and Compose runtime verification is `BLOCKED — ENVIRONMENT`. |
| Git repository                 | `False` — no commit, push, PR, review or signing evidence exists.                      |
| SMTP / S3 / GitHub credentials | All checked names `UNSET_OR_EMPTY`; no value was printed.                              |
| Redis ports 6379 / 6381        | Not listening.                                                                         |
| Port 5432                      | Listening, but identity was not established; not contacted as a production target.     |
| Hosted workflow execution      | `BLOCKED — ENVIRONMENT`.                                                               |
| Browser E2E runtime            | `BLOCKED — ENVIRONMENT`; 44 tests in 4 files were statically discovered.               |

Do not assume the existing port 5432 listener is the disposable Phase 5 database. Do not reset, drop, truncate or migrate it.

## 2. Service topology

The full local stack is defined in `docker-compose.yml`:

| Service  | Purpose                           | Port default | Healthcheck                                        | Dependency gate          |
| -------- | --------------------------------- | ------------ | -------------------------------------------------- | ------------------------ |
| postgres | Local PostgreSQL                  | 5432         | `pg_isready`                                       | none                     |
| redis    | Cache/queue logical DB separation | 6379         | `redis-cli ping`                                   | none                     |
| adminer  | Database UI                       | 8080         | inherited image behavior                           | postgres healthy         |
| backend  | NestJS API                        | 4000         | `GET /api/v1/health/ready`, raw `.status === 'ok'` | postgres + redis healthy |
| worker   | `node dist/workers/main.js`       | n/a          | verifies the worker process command line           | postgres + redis healthy |
| frontend | Next.js standalone BFF/web        | 3000         | `GET /api/health`                                  | backend healthy          |

Volumes: `postgres-data`, `redis-data`, `attachment-storage`. Network: `delflow-net`.

## 3. Required configuration

Provide values through environment variables or an untracked `.env` file; never commit them.

| Group         | Required for full runtime                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Database      | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`, `DATABASE_URL`                                   |
| Redis         | `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` when used, distinct `REDIS_DB_CACHE` and `REDIS_DB_QUEUE`                 |
| Auth          | `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`; production pins `BCRYPT_ROUNDS=12` and inherited TTL/lockout values         |
| Storage       | `STORAGE_DRIVER`; `STORAGE_DOWNLOAD_TOKEN_SECRET` is mandatory in Compose; S3 credentials required when driver is `s3` |
| Mail          | SMTP host/from required in production; development inbox must be disabled in production                                |
| Web           | `APP_URL`, `FRONTEND_URL`, `API_PORT`, `FRONTEND_PORT`, `CORS_ORIGINS`, `NEXT_PUBLIC_API_URL`                          |
| Observability | `LOG_LEVEL`; `APP_NAME`; request IDs are propagated automatically                                                      |

Production validation rejects placeholder JWT/database/download-token secrets, missing SMTP host/from, enabled development mail, incomplete S3 credentials, non-12 bcrypt rounds and shared Redis cache/queue DB indices. Error messages contain property names rather than values.

## 4. Safe local verification sequence

Run these only when Docker/Compose is installed and the target is explicitly disposable:

1. Confirm no service owns the intended ports and that no production database is targeted.
2. Populate `.env` from `.env.example` with local-only values; never print or commit secrets.
3. `pnpm.cmd install --frozen-lockfile` from `E:\DelFlow`.
4. `pnpm.cmd lint`, `pnpm.cmd typecheck`, `pnpm.cmd test`, `pnpm.cmd test:coverage`, `pnpm.cmd build`.
5. `docker compose config` to inspect the resolved Compose model before startup.
6. `docker compose up -d --build` for the full stack, or `docker compose -f docker/docker-compose.yml up -d` for infrastructure only.
7. `docker compose ps` and wait for all healthchecks to report healthy.
8. Probe `http://localhost:4000/api/v1/health` and `http://localhost:4000/api/v1/health/ready`; readiness must return raw status `ok` or HTTP `503`.
9. Probe the BFF at `http://localhost:3000/api/health` and `http://localhost:3000/api/health/ready`.
10. Run `pnpm.cmd --filter @delflow/backend test:e2e` only against the dedicated disposable database, and `pnpm.cmd exec playwright test` only against the running disposable web stack.

No step above was executed against containers in this Phase 5 verification because Docker is unavailable. Do not run destructive cleanup on a shared database.

## 5. Routine health and observability

- **Liveness:** `GET /api/v1/health` returns the dependency report inside the standard envelope.
- **Readiness:** `GET /api/v1/health/ready` is unwrapped and returns `503` when Postgres, Redis or queue connectivity is degraded.
- **BFF:** `/api/health` and `/api/health/ready` proxy to the backend with request-ID propagation.
- **Logs:** structured JSON containing `timestamp`, `level`, `service`, optional `context`, optional `requestId`, `message`, `method`, `path` and `statusCode`.
- **Request IDs:** the API generates/exposes `x-request-id`; BFF errors include a real UUID in the body and header. Queue jobs carry correlation IDs only when an active context exists.
- **Debug:** `debug` is suppressed in production. Never lower log levels in production to troubleshoot sensitive payloads.
- **Queue failures:** inspect redacted dead-letter metadata and worker monitor logs. Do not log raw job payloads, tokens or credentials.

## 6. Incident response

| Symptom                       | Safe first action                                                                                                                   |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Readiness returns 503         | Inspect structured logs for the failing dependency; verify service health and configuration. Do not delete data or reset databases. |
| Backend container unhealthy   | Check `docker compose logs backend`, then `docker compose restart backend` only in a disposable environment after preserving logs.  |
| Worker container unhealthy    | Check `docker compose logs worker`; verify `dist/workers/main.js`, Redis DB separation and queue connectivity.                      |
| Cache failures                | Confirm the service degrades to fresh queries; do not flush a shared Redis instance.                                                |
| Dead letters present          | Inspect redacted metadata and correlation IDs; replay only after root cause is understood and owner approves.                       |
| E2E cleanup foreign-key error | Preserve the log and route repair to the inherited Phase 1 harness owner; do not delete users or owner rows to force a pass.        |
| Suspected secret exposure     | Stop sharing the log, rotate through the owner-approved secret process, and record the incident without printing values.            |

## 7. Monitoring limitations

No external monitoring provider, alert route, hosted CI run or production-like load generator was available. Therefore:

- p95 reads `<200ms` and writes `<400ms` are **NOT MEASURED**; `BLK-12` remains open.
- TLS/reverse-proxy evidence is absent; `BLK-11` remains open.
- SMTP/S3/GitHub verification is absent; `BLK-13`, `BLK-14`, RPT-11 and hosted CI/CD remain open.
- Local health/readiness and structured logs are candidates for monitoring integration, not proof of an external monitor.

## 8. Escalation and change control

Escalate to the owner before any release verdict change, production deployment, DNS change, production secret/data change, destructive migration, repository initialization, push or external-provider provisioning. All inherited blocker IDs stay unchanged; Phase 5 evidence is candidate evidence only.

For further detail, see [PHASE-5-DEPLOYMENT-GUIDE.md](PHASE-5-DEPLOYMENT-GUIDE.md) and [PHASE-5-ACCEPTANCE-REPORT.md](PHASE-5-ACCEPTANCE-REPORT.md).
