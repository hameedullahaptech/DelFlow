# DelFlow

> **Release status (2026-11-28):** Phase 1 and Phase 2 are implemented and verified on disposable local stacks, but the combined release verdict is `BLOCKED`. Phase 1 implementation is `PARTIALLY ACCEPTED`; Phase 2 functional implementation is `ACCEPTED` and overall SRS implementation is `PARTIALLY ACCEPTED`. Phase 3 remains `ON HOLD — AWAITING EXPLICIT USER APPROVAL`; Phase 4/5 are not implemented. See [docs/PHASE-1-2-RELEASE-READINESS.md](docs/PHASE-1-2-RELEASE-READINESS.md).

DelFlow is an enterprise project and task management platform being delivered in five phases. This repository contains **Phase 0: the verified technical foundation**, **Phase 1: authentication, users, roles, and permissions/RBAC**, **Phase 2: projects, membership, tasks, comments and attachments**, and inherited Phase 3 engagement work. Phase 4 reports/search/settings and Phase 5 hardening are intentionally deferred. The README setup sections below retain the original Phase 1-era wording for historical context; the release-readiness document is authoritative for current status.

## Technology stack

| Layer    | Technologies                                                                                                                                             |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend | Next.js 15 (App Router), React 19, TypeScript (strict), Tailwind CSS 3, shadcn/UI patterns, Lucide, TanStack Query, Zustand, React Hook Form, Zod, Axios |
| Backend  | NestJS 11, TypeScript (strict), Prisma 6, PostgreSQL, Redis, BullMQ 5, class-validator, class-transformer, Swagger/OpenAPI                               |
| Tooling  | pnpm workspaces, Docker Compose, GitHub Actions, ESLint, Prettier, Jest, Supertest, Husky, lint-staged                                                   |

## Prerequisites

- Node.js 20+ (Node 22 LTS recommended)
- pnpm 10.34.9 (`corepack enable` or `npm install -g pnpm@10.34.9`)
- Docker Engine with Compose v2 (for the full stack)
- PostgreSQL 16 and Redis 7 if running services directly on the host

## Installation

```bash
git clone <repository-url> delflow
cd delflow
cp .env.example .env
pnpm install
```

Replace every `CHANGE_ME` placeholder in `.env` before starting the API. Generate JWT secrets with `openssl rand -base64 48`.

## Environment setup

The API validates all required environment variables at startup and refuses to start when:

- a required variable is missing or malformed;
- `REDIS_DB_CACHE` equals `REDIS_DB_QUEUE`;
- production starts with placeholder secrets/credentials.

`frontend/.env.example` documents the browser-visible API URL. `NEXT_PUBLIC_API_URL` must be set at **build time** because Next.js inlines it into the client bundle.

## Development commands

From the repository root:

```bash
pnpm dev              # API and frontend in watch mode
pnpm build            # production builds for both applications
pnpm lint             # ESLint for both applications
pnpm typecheck        # strict TypeScript checks
pnpm test             # Jest unit/integration tests
pnpm format           # Prettier write
pnpm format:check     # Prettier check
pnpm db:generate      # regenerate Prisma Client
pnpm db:migrate       # apply migrations (deploy)
pnpm db:studio        # Prisma Studio
pnpm --filter @delflow/backend bootstrap:admin  # explicit admin, env vars or hidden prompt
pnpm --filter @delflow/backend openapi:generate # regenerate docs/api/phase-1-openapi.json
```

Run processes individually when needed:

```bash
pnpm --filter @delflow/backend dev
pnpm --filter @delflow/frontend dev
pnpm --filter @delflow/backend dev:worker
```

## Docker commands

```bash
pnpm docker:up                                  # full stack: Postgres, Redis, Adminer, API, worker, frontend
pnpm docker:down                                # stop containers (data volumes are retained)
docker compose -f docker/docker-compose.yml up -d  # infrastructure only
docker compose logs -f backend frontend worker
```

The root `docker-compose.yml` uses health checks and service dependencies so the API and worker start only after PostgreSQL and Redis are ready. Adminer is available at `http://localhost:8080` by default.

## Database setup

```bash
# With Docker infrastructure running
pnpm db:migrate
pnpm --filter @delflow/backend db:migrate:dev   # create a development migration
bash scripts/generate-migration.sh <name>      # create an empty migration for review
bash scripts/seed-db.sh                        # verify seed pipeline
bash scripts/reset-db.sh --force                # destructive: reset and re-seed
```

Phase 1 adds seven tables in a new migration: `users`, `refresh_tokens`, `password_reset_tokens`,
`roles`, `permissions`, `user_roles`, and `role_permissions`. The applied Phase 0 baseline migration is
never edited or reset. Seeding is idempotent for the permission catalog and the `super_admin`/`member`
system roles. No administrator is seeded automatically; use the explicit bootstrap command after
setting `BOOTSTRAP_ADMIN_EMAIL` and either `BOOTSTRAP_ADMIN_PASSWORD` or the interactive prompt.

## Redis and queues

- Cache uses logical database `REDIS_DB_CACHE` (default `0`).
- BullMQ uses logical database `REDIS_DB_QUEUE` (default `1`).
- The API and worker are separate processes.
- Queues: `email`, `notifications`, `reminders`, `reports`, `imports`, `scheduler`.
- Retry defaults: 5 attempts, exponential backoff from 2000 ms.
- Phase 1 originally registered the `email` processor for password-reset jobs; later phase processors are recorded in the phase acceptance documents and the current status is authoritative in `docs/PHASE-1-2-RELEASE-READINESS.md`.
- SMTP is used when configured. Outside production without SMTP, mail is captured in a development-only inbox and logs state explicitly that delivery was simulated.

## Verify the foundation

```bash
curl http://localhost:4000/api/v1/health
curl http://localhost:3000/api/health
```

Swagger UI: `http://localhost:4000/api/docs`. The dashboard at `http://localhost:3000/dashboard` renders live API/dependency status. Phase 1 sign-in is at `/login`; protected pages are `/profile`, `/users`, and `/roles`.

See `docs/PHASE-1-API.md`, `docs/PHASE-1-SECURITY.md`, `docs/PHASE-1-IMPLEMENTATION-PLAN.md`, and
`docs/api/phase-1-openapi.json` for contracts and design decisions.

## Troubleshooting

| Symptom                             | Action                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------- |
| `Invalid environment configuration` | Check `.env` against `.env.example`; messages list property names, never values.                    |
| Health reports `degraded`           | Confirm PostgreSQL/Redis are running and `DATABASE_URL`/`REDIS_*` point to them.                    |
| Frontend shows API unreachable      | Verify `NEXT_PUBLIC_API_URL` was set at build time and `CORS_ORIGINS` includes the frontend origin. |
| Prisma client errors                | Run `pnpm db:generate` after changing `schema.prisma`.                                              |
| Docker build fails on lockfile      | Run `pnpm install` locally and commit the updated `pnpm-lock.yaml`.                                 |

## Roadmap discipline

The historical Phase 1 boundary stopped before Phase 2. The current workspace includes Phase 1 and Phase 2 plus inherited Phase 3 work; Phase 4 reports/search/settings and Phase 5 hardening remain deferred. See `docs/PHASE-1-2-RELEASE-READINESS.md` for current verdicts, `docs/SRS-TDD.md` for the Phase 0 source-of-truth specification, and `docs/adr/` for architectural decisions.
