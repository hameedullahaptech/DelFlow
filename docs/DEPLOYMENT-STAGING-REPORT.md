# DelFlow staging deployment preparation report

**Date:** 2026-12-19  
**Scope:** Inspection and deployment preparation only (no remote deployment, no Git push, no database import, no paid infrastructure creation).  
**Status:** **NOT DEPLOYED.** Staging preparation is blocked pending manual approvals and infrastructure provisioning.

## 1. Inspection summary

### Workspace / Git

- Workspace: `E:\DelFlow` (pnpm monorepo, `pnpm@10.34.9`, Node `>=20`).
- Packages: `frontend` (`@delflow/frontend`, Next.js 15.5.29), `backend` (`@delflow/backend`, NestJS 11.2.12, Prisma 6.19.3).
- Git: **not a Git repository** (`E:\DelFlow` has no `.git`). No remote, no branch, no Vercel Git integration possible until a repository is created and pushed with explicit approval.
- Existing Vercel config: none found (`vercel.json` absent at root and frontend; no `.vercel` link).
- Vercel CLI: installed (`65.16.0`) but **not authenticated** (`vercel whoami --format json` reports `loggedIn: false`).

### Runtime architecture (from source)

- Frontend is a Next.js 15 App Router app. Browser code calls same-origin BFF routes under `/api/*` (`frontend/src/services/api-client.ts`, base URL `/api`). No `NEXT_PUBLIC_*` API URL is used by source.
- BFF route handlers proxy to the NestJS backend server-side (`frontend/src/lib/server/backend.ts`). Backend base URL is resolved as:
  1. `API_INTERNAL_URL`
  2. `NEXT_PUBLIC_API_URL` (fallback)
  3. `http://localhost:4000/api/v1` (local default)
- Auth is cookie-based through the BFF: HttpOnly access/refresh cookies + readable CSRF cookie (`delflow_access`, `delflow_refresh`, `delflow_csrf`). BFF validates CSRF on mutating auth routes, forwards `x-request-id`, refreshes once on 401, and clears cookies on refresh failure.
- Backend is a NestJS API (`/api/v1` prefix) with Helmet, strict DTO validation, global exception filter, response wrapping, sensitive-output interceptor, request-ID correlation, CORS allow-list, and Redis-backed rate limiting.
- Worker is a separate process (`backend/src/workers/main.ts`, `node dist/workers/main.js`) registering BullMQ processors (email, attachment cleanup, notifications, reminders, report export) and queue health monitoring.
- Storage supports `local` and `s3` drivers (`backend/src/modules/attachments/storage.service.ts`). Local storage is unsuitable for ephemeral/multi-instance deployment; S3-compatible object storage is required for staging uploads.

## 2. Deployment architecture (staging only)

| Component | Target | Notes |
|---|---|---|
| Frontend | Vercel (Next.js) | Deploy only `frontend` as the Vercel project root. Do not deploy the whole monorepo as one app. |
| Backend API | Persistent Node.js host (e.g. Render/Railway/Fly/VM/container platform) | Must support long-running NestJS process, health checks, secrets, TLS, and outbound access to Postgres/Redis. |
| BullMQ worker | Separate persistent worker process on same backend platform | **Must not run inside Vercel functions.** Use same image/build as backend with command `node dist/workers/main.js`. |
| PostgreSQL | Managed PostgreSQL 18-compatible service | Isolated staging database only. Use provider connection string; verify SSL. Do not import dev/prod data without explicit approval. |
| Redis | Managed Redis-compatible service supporting BullMQ | Isolated staging instance. BullMQ requires a durable Redis-compatible service; serverless Redis must be verified for BullMQ blocking commands/TLS behavior before use. |
| Object storage | S3-compatible bucket (staging) | Required when attachment uploads are used. Local disk is not persistent on Vercel or ephemeral containers. |

## 3. Vercel frontend preparation

### Recommended Vercel project settings (verify in UI/CLI before deploy)

- **Root Directory:** `frontend`
- **Framework Preset:** Next.js
- **Install Command:** `pnpm install --frozen-lockfile` (run from repo root context via Vercel monorepo install, or `cd .. && pnpm install --frozen-lockfile` depending on Vercel project layout; verify during setup)
- **Build Command:** `pnpm build` (or `pnpm --filter @delflow/frontend build` when building from repo root)
- **Output:** Next.js default (`.next`) — do **not** force standalone for Vercel.
- **Node.js:** 20.x/22.x (match project support; Vercel default acceptable if compatible).

### Frontend env/config findings

- `frontend/next.config.ts` is Vercel-safe (standalone only when `NEXT_STANDALONE=true`).
- BFF uses `API_INTERNAL_URL` server-side; set this in Vercel to the staging backend base URL including `/api/v1` (e.g. `https://<staging-backend>/api/v1`).
- No `NEXT_PUBLIC` secrets are required by source. Do not expose backend secrets as `NEXT_PUBLIC_*`.
- Cookies are `secure` in production mode (`NODE_ENV=production`), `SameSite=Lax`, HttpOnly for auth tokens. This works for same-site Vercel frontend -> BFF -> backend calls because browser only talks to Vercel.
- CORS is enforced by backend (not frontend). Backend `CORS_ORIGINS` must include the exact Vercel staging origin(s). Preview URLs change; use a stable staging domain or carefully managed allow-list.
- Request IDs are forwarded/normalized by BFF.

### Local/build verification status

- **Not run in this pass** (no source changes made; existing prior local verification was on a disposable stack). Before any Vercel deploy, run:
  - `pnpm --filter @delflow/frontend lint`
  - `pnpm --filter @delflow/frontend typecheck`
  - `pnpm --filter @delflow/frontend test`
  - `pnpm --filter @delflow/frontend build` (with safe local/staging env)

## 4. NestJS backend preparation

### Build/start commands

- Install: `pnpm install --frozen-lockfile`
- Prisma client: `pnpm --filter @delflow/backend db:generate`
- Build: `pnpm --filter @delflow/backend build`
- API start: `pnpm --filter @delflow/backend start` (`node dist/main.js`)
- Worker start: `pnpm --filter @delflow/backend start:worker` (`node dist/workers/main.js`)

### Runtime requirements confirmed in source

- Port: `API_PORT` (default 4000); app listens on `0.0.0.0` — compatible with container hosts.
- Health endpoints: `GET /api/v1/health` (report) and `GET /api/v1/health/ready` (503 when degraded). Frontend BFF health is `GET /api/health`.
- Production validation (`backend/src/config/env.validation.ts`) requires/fails on:
  - missing/malformed required env vars
  - placeholder `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `DATABASE_URL`
  - missing `SMTP_HOST` / `SMTP_FROM`
  - `ENABLE_DEV_MAIL_INBOX=true`
  - missing/non-placeholder `STORAGE_DOWNLOAD_TOKEN_SECRET`
  - S3 driver without endpoint/bucket/credentials
  - auth TTL/rounds/lockout values differing from Phase 1 security policy
  - same Redis logical DB for cache and queue
- CORS allow-list is explicit (`CORS_ORIGINS`, comma-separated). Credentials mode is false at API layer; browser auth is handled by BFF cookies.
- `TRUSTED_PROXIES` must be configured to the hosting provider proxy CIDRs/IPs when behind a load balancer; leave empty only when direct.
- Swagger is disabled in production (`NODE_ENV=production`).
- Graceful shutdown hooks are enabled for API; worker handles SIGTERM/SIGINT.

### Deployment caveats

- Backend cannot be deployed to Vercel as a persistent NestJS/BullMQ service. Use a persistent Node host.
- `STORAGE_DRIVER=local` is not safe for staging beyond disposable single-instance tests; use S3.
- Prisma migration deployment (`prisma migrate deploy`) must run as a controlled release step against the **staging** database only, after backup/approval.

## 5. Database and Redis configuration (staging)

- PostgreSQL target: **18-compatible** (project validated against PostgreSQL 18.7; Prisma 6.19.3 supports PG 18).
- Required: `DATABASE_URL` (provider-issued, secret). No `DIRECT_URL`/`DATABASE_DIRECT_URL` is used by current schema/config.
- Redis: current code uses discrete `REDIS_HOST`/`REDIS_PORT`/`REDIS_PASSWORD`/`REDIS_DB_CACHE`/`REDIS_DB_QUEUE`; it **does not read `REDIS_URL`** and does not configure TLS. This is a staging deployment blocker for managed Redis providers that require TLS/URL-only credentials.
- BullMQ uses a dedicated Redis connection with `maxRetriesPerRequest=null` (correct for BullMQ). Cache uses a separate logical DB.
- Do not print or commit credentials. Do not import development backup into production. Any staging data import requires explicit approval.

## 6. Environment variable checklist (names only)

### Frontend (Vercel)

| Variable | Purpose |
|---|---|
| `API_INTERNAL_URL` | Server-side BFF target for Nest API, including `/api/v1` (preferred). |
| `NODE_ENV` | Runtime mode (`production` for staging runtime behavior). |
| `NEXT_PUBLIC_API_URL` | Optional fallback only if `API_INTERNAL_URL` unset; not required by source. Do not put secrets here. |

### Backend API (persistent host)

| Variable | Purpose |
|---|---|
| `NODE_ENV` | Must be `production` for staging/prod runtime behavior. |
| `APP_NAME` | Service name. |
| `APP_URL` | Public backend URL. |
| `FRONTEND_URL` | Public frontend URL (used for links/CORS context). |
| `API_PORT` | Listen port (provider may inject `PORT`; see manual action). |
| `API_PREFIX` | API prefix (`api/v1`). |
| `DATABASE_URL` | PostgreSQL connection string (secret). |
| `REDIS_HOST` | Redis host. |
| `REDIS_PORT` | Redis port. |
| `REDIS_PASSWORD` | Redis password/token where required. |
| `REDIS_DB_CACHE` | Redis logical DB for cache. |
| `REDIS_DB_QUEUE` | Redis logical DB for BullMQ (must differ from cache). |
| `REDIS_MAX_RETRIES_PER_REQUEST` | Redis retry setting. |
| `REDIS_CONNECT_TIMEOUT_MS` | Redis connect timeout. |
| `JWT_ACCESS_SECRET` | Access-token signing secret (secret). |
| `JWT_REFRESH_SECRET` | Refresh-token signing secret (secret). |
| `JWT_ACCESS_TTL_SECONDS` | Access token TTL; production validation requires `900`. |
| `JWT_REFRESH_TTL_SECONDS` | Refresh token TTL; production validation requires `604800`. |
| `BCRYPT_ROUNDS` | Password hash rounds; production requires `12`. |
| `LOGIN_FAILURE_LIMIT` | Login failure limit; production requires `5`. |
| `LOGIN_LOCKOUT_SECONDS` | Lockout window; production requires `900`. |
| `PASSWORD_RESET_TTL_SECONDS` | Reset token TTL; production requires `900`. |
| `ENABLE_DEV_MAIL_INBOX` | Must be `false` in production/staging. |
| `AUTH_TEST_CLOCK_OFFSET_MS` | Test-only clock offset; keep `0`/unset. |
| `SMTP_HOST` | SMTP host (required in production). |
| `SMTP_PORT` | SMTP port. |
| `SMTP_USER` | SMTP username. |
| `SMTP_PASSWORD` | SMTP password (secret). |
| `SMTP_FROM` | From address (required in production). |
| `STORAGE_DRIVER` | `s3` for staging uploads; `local` only for disposable local use. |
| `STORAGE_LOCAL_PATH` | Local path when `local` driver is used. |
| `STORAGE_DOWNLOAD_TOKEN_SECRET` | Download-token secret (required in production). |
| `STORAGE_SIGNED_URL_TTL_SECONDS` | Signed URL TTL. |
| `ATTACHMENT_CLEANUP_DELAY_HOURS` | Cleanup delay. |
| `S3_ENDPOINT` | S3-compatible endpoint (required for S3). |
| `S3_BUCKET` | Bucket name (required for S3). |
| `S3_REGION` | S3 region. |
| `S3_ACCESS_KEY_ID` | S3 access key (secret). |
| `S3_SECRET_ACCESS_KEY` | S3 secret key (secret). |
| `S3_FORCE_PATH_STYLE` | Path-style addressing flag. |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins (exact staging URLs). |
| `LOG_LEVEL` | Log level. |
| `QUEUE_CONCURRENCY` | Worker/API queue concurrency setting. |
| `QUEUE_RETRY_ATTEMPTS` | Job retry attempts. |
| `QUEUE_RETRY_BACKOFF_DELAY_MS` | Retry backoff. |
| `WORKER_HEALTH_INTERVAL_MS` | Worker health probe interval. |
| `RATE_LIMIT_TTL_MS` | Rate-limit window. |
| `RATE_LIMIT_LIMIT` | Rate-limit max. |
| `RATE_LIMIT_DEV_MULTIPLIER` | Non-production only multiplier. |
| `TRUSTED_PROXIES` | Trusted proxy IPs/CIDRs. |
| `DB_POOL_SIZE` | Prisma/DB pool size. |

### Worker (same as backend)

Use the same backend env set, plus the same `DATABASE_URL`/Redis/SMTP/storage settings. Worker command: `node dist/workers/main.js`.

## 7. Security and release blockers

- **No Git repo / no remote** — cannot connect Vercel Git deploy safely.
- **Vercel CLI not authenticated** — manual login required.
- **No staging backend host provisioned** — Vercel frontend alone cannot run Nest API or BullMQ worker.
- **No managed staging PostgreSQL/Redis provisioned**.
- **Redis URL/TLS gap:** code supports host/port/password only; many managed Redis providers require TLS and/or `rediss://` URL. Needs code/config adjustment before using such providers.
- **PORT env mismatch risk:** backend reads `API_PORT`, not `PORT`; many hosts inject `PORT`. Set `API_PORT` explicitly or add compatible handling with approval.
- **S3 required for staging uploads:** local storage is ephemeral.
- **Production validation is strict:** SMTP, non-placeholder secrets, S3 fields (when S3), and fixed auth security values are mandatory.
- **CORS preview-domain risk:** Vercel preview URLs change; backend allow-list must be managed.
- **Repo contains local `.env` and `dump.rdb` files** (not read for secrets). Ensure they are never deployed/committed; `.gitignore` ignores `.env` but a real `.env` exists locally.
- **Existing release status remains BLOCKED** (Phase 5/owner decisions/inherited blockers). This staging prep does not change that.

## 8. Manual actions required before remote deployment

1. Approve staging target providers (Vercel + backend host + managed PG18 + managed Redis + S3-compatible storage).
2. Create/confirm a Git repository and remote; commit intended deployment changes only after review.
3. Authenticate Vercel CLI (`vercel login`) or connect the GitHub/GitLab project in Vercel UI.
4. Provision isolated staging PostgreSQL 18 and Redis instances; store secrets in provider secret managers.
5. Decide Redis compatibility path (provider supports plain host/port DB selection, or patch backend to support `REDIS_URL`/TLS).
6. Provision staging S3-compatible bucket/credentials.
7. Set backend env vars (names above) in backend host and worker; set `API_INTERNAL_URL` in Vercel.
8. Run `prisma migrate deploy` against the staging DB as an explicit, approved release step.
9. Deploy backend + worker, verify `/api/v1/health` and `/api/v1/health/ready`.
10. Deploy Vercel frontend (preview/staging), verify BFF `/api/health`, login, refresh, protected routes, and a safe worker-triggering flow.
11. Confirm no secrets in client bundles/logs and record evidence.

## 9. Verification matrix

| Check | Status |
|---|---|
| Project inspection | **Locally verified** |
| Vercel root/config determination (`frontend`) | **Locally verified** |
| Frontend/backend build commands identified | **Locally verified** |
| Next/TS/Jest production build & tests in this pass | **Not verified** |
| Vercel authentication | **Not verified / blocked** (CLI not logged in) |
| Remote staging deployment | **Not deployed** |
| Backend runtime on hosting provider | **Not deployed** |
| Managed PostgreSQL/Redis provisioning | **Not verified** |
| Prisma migration on staging DB | **Not verified** (approval required) |
| Auth/login/refresh runtime on staging | **Not verified** |
| BullMQ worker staging runtime | **Not verified** |
| Secret exposure scan on deployed bundle/logs | **Not verified** |

## 10. Explicit stop / approval gate

No remote deployment, Git push, database import, or paid infrastructure creation was performed.

**Approval needed before next actions:** confirm (a) staging provider choices, (b) Vercel login/connection method, (c) whether to patch Redis config for `REDIS_URL`/TLS, (d) whether to make backend listen on `PORT` when present, (e) authorized staging DB migration/import plan, and (f) the exact staging domain/CORS values.