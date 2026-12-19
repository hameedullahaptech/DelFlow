# Development guide

## Local development

1. Copy `.env.example` to `.env` and replace placeholders.
2. Run `pnpm install`.
3. Start infrastructure with `docker compose -f docker/docker-compose.yml up -d`, or use the full stack with `pnpm docker:up`.
4. Run `pnpm db:migrate`, `pnpm --filter @delflow/backend db:seed`, and `pnpm dev`.
5. Create the first administrator explicitly with `pnpm --filter @delflow/backend bootstrap:admin` using `BOOTSTRAP_ADMIN_EMAIL`/`BOOTSTRAP_ADMIN_PASSWORD` or the hidden interactive prompt.
6. Start the worker with `pnpm --filter @delflow/backend dev:worker` so password-reset email jobs are processed.
7. Open `http://localhost:3000/dashboard`, `/login`, `http://localhost:4000/api/v1/health`, and `http://localhost:4000/api/docs`.

## Coding standards

- Folders and files: `kebab-case`; files include their kind where meaningful (for example `health.service.ts`).
- React components: `PascalCase`. API routes: plural kebab-case nouns. Database identifiers: `snake_case`.
- TypeScript strict mode in both applications. No `any`, no commented-out code, no swallowed errors.
- Backend DTOs use class-validator/class-transformer and Swagger decorators. Frontend forms use Zod via React Hook Form.
- Axios imports are restricted to `frontend/src/services` by ESLint.
- Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`, `build:`, `ci:`).
- Short-lived feature branches from `main`; pull requests require green CI.

## Testing

```bash
pnpm test              # all workspace tests
pnpm lint
pnpm typecheck
pnpm format:check
pnpm build
pnpm --filter @delflow/backend test:e2e       # isolated DB/Redis integration and security suites
pnpm exec playwright test                     # browser journeys against running frontend/API/worker
pnpm --filter @delflow/backend openapi:generate
```

Backend Jest suites cover configuration validation, bootstrap/health endpoint, correlation logging, Prisma/Redis health, error handling, queue defaults, and Phase 1 auth/user/role/permission/email/guard behavior. Frontend Jest suites cover layout, providers, service validation, feedback states, health rendering, and Phase 1 forms/session/CSRF helpers. Integration suites require `DATABASE_URL` and Redis settings for an isolated database/instance; they must never point at a developer's primary database.

## Database workflow

Create migrations only from intentional schema changes:

```bash
bash scripts/generate-migration.sh add_projects
pnpm db:migrate
```

Never hand-edit an applied migration. Add the owning domain's tables in the phase that implements that domain.

## Branching strategy

- `main` is always deployable.
- `feature/<short-name>`, `fix/<short-name>`, `chore/<short-name>` branches are short-lived.
- Squash or rebase before merge; keep history readable and Conventional Commit compliant.
