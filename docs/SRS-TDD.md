# DelFlow SRS / TDD baseline

## Status

This document records the Phase 0 technical specification provided for this project. It is the source of truth for the foundation. If a separately authored SRS/TDD is supplied later, that document must be appended or explicitly supersede this baseline through an ADR — it must not be silently overwritten.

## Product

DelFlow is a multi-tenant-ready enterprise project and task management platform. Future capabilities include projects, tasks, assignment, progress tracking, collaboration, roles/permissions, notifications, activity monitoring, reports, and search. The architecture must also support future ERP, CRM, HRMS, inventory, and help desk products. Phase 0 delivers infrastructure only.

## Functional requirements (Phase 0)

- FR-01: pnpm workspace with separate frontend and backend applications.
- FR-02: Next.js App Router shell with separate authentication and application route groups, providers, error/loading/not-found states, responsive enterprise layout, light/dark readiness.
- FR-03: NestJS modular monolith with centralized configuration, validation, serialization, logging, correlation IDs, security headers, CORS allow-list, Swagger, version prefix `/api/v1`, and graceful shutdown.
- FR-04: `GET /api/v1/health` reports application status and PostgreSQL/Redis connectivity without secrets.
- FR-05: Prisma/PostgreSQL foundation with UUID, timestamp, and soft-delete conventions reserved for future domain models.
- FR-06: Redis cache/queue logical database separation and lifecycle management.
- FR-07: BullMQ queue registration for email, notifications, reminders, reports, imports, scheduler; configurable concurrency; 5 attempts with exponential 2000 ms backoff; separate worker process; graceful shutdown; failed-job infrastructure.
- FR-08: Docker Compose for PostgreSQL, Redis, API, frontend, worker, and Adminer; multi-stage Dockerfile foundations.
- FR-09: Documentation, CI, and CD gates.
- FR-10: Real foundation tests and verified acceptance criteria.

## Non-functional requirements

- Strict TypeScript, small reusable components, Zod/class-validator validation, accessible UI, no hardcoded credentials, no secrets in bundles, parameterized database access.
- Stateless API instances; shared state only in Redis; horizontally scalable design without microservices in Phase 0.
- Structured JSON logs with `error`, `warn`, `info`, `debug`; debug disabled in production; `x-request-id` propagation including queue preparation.
- Error format: `{statusCode, message, error, path, timestamp}` (the implementation adds `requestId`).
- Conventional Commits and short-lived feature branches.

## Assumptions documented during implementation

1. No pre-existing SRS/TDD file was present in the workspace; this file is the initial baseline, not an overwrite.
2. Because authentication belongs to Phase 1, the `(auth)` route group contains an informational page rather than a non-functional sign-in form.
3. Phase 0 has no domain tables; the baseline migration is intentionally empty of business data while proving migration infrastructure.
4. Docker and Redis binaries are not installed in every development environment; Docker Compose definitions are provided and validated statically where the runtime is unavailable.
5. CD workflows use approval gates and do not perform deployment until real credentials/targets are configured.

## Traceability

Acceptance criteria from the Phase 0 brief map to verification commands in `README.md` and `docs/DEVELOPMENT.md`; architectural decisions are recorded in `docs/adr/`.
