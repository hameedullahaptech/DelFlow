# DelFlow architecture

> **Audit note (2026-11-28):** The historical phase-by-phase statements below are preserved as implementation history. Current verification status, strict SRS deviations and release blockers are authoritative in [PHASE-1-2-RELEASE-READINESS.md](PHASE-1-2-RELEASE-READINESS.md). In particular, `backend/src/common` currently imports some permissions/users/redis module symbols, which is a documented deviation from the SRS §10 "no domain imports in common/" rule; authorization behavior itself is verified.

## Overview

DelFlow is a **modular monolith** with two deployable applications: a Next.js frontend and a NestJS API. They share a pnpm workspace but no runtime code. Infrastructure (PostgreSQL, Redis, BullMQ) is externalized so API instances remain stateless and horizontally scalable.

```text
Browser → Next.js BFF (HttpOnly cookies + CSRF) → Axios service layer → NestJS /api/v1
                                                        ↓
                              modules → injected services / domain events
                                 ↓                 ↓               ↓
                            PostgreSQL           Redis          BullMQ queues
                                                                    ↓
                                                              worker process
```

## Module boundaries

- Each backend business domain will live in `backend/src/modules/<domain>` with its own controller, service, and DTOs.
- Cross-module calls go through injected service interfaces or `EventBusService`; no module imports another module's Prisma repository.
- `backend/src/common` contains framework-level decorators, filters, guards, interceptors, middleware, pipes, constants, interfaces, and utilities. Phase 1 adds the global rate-limit, JWT authentication, and permissions guards there.
- `backend/src/database/prisma` is the only Prisma access point; `PrismaService` owns the connection lifecycle.
- `backend/src/config` is the only configuration reader; modules inject `AppConfigService`.

## Frontend architecture

- `src/app` uses the App Router with `(auth)` and `(app)` route groups. Server Components are the default; `'use client'` is limited to interactive shells and providers.
- `src/services` is the only place Axios is imported or HTTP calls are made. Components call hooks/services, never Axios.
- TanStack Query owns server state; Zustand owns only genuinely global UI state (mobile sidebar and toast-related UI flags). Session state lives in HttpOnly cookies handled by BFF route handlers, not client stores.
- Zod schemas in `src/schemas` validate API responses and form data.
- `src/components/ui` holds shadcn/UI-style primitives, `shared` holds reusable feature-agnostic components, and `layout` holds the application shell.
- `src/providers` composes TanStack Query and the global toast provider; error, global-error, loading, and not-found boundaries are wired at the route root.

## Backend architecture

- Bootstrap (`main.ts`) validates configuration, sets up Helmet, CORS allow-list, request correlation, global validation, exception serialization, response envelopes, Swagger, and graceful shutdown. Phase 1 adds globally ordered `RateLimitGuard`, `JwtAuthGuard`, and `PermissionsGuard`; `@Public()` routes remain reachable.
- `CorrelationContextService` generates or accepts `x-request-id` and exposes it to JSON logs and queue job headers via `AsyncLocalStorage`.
- `AllExceptionsFilter` emits `{statusCode, message, error, path, timestamp, requestId}` and never exposes stack traces or secrets.
- `ResponseWrapInterceptor` emits `{statusCode, data, requestId, timestamp}` for successful responses.
- Health checks verify PostgreSQL with `SELECT 1`, Redis with `PING` on the cache connection, and BullMQ's Redis connection with `PING`. No secrets appear in the response.

## Database architecture

- Prisma Client is generated from `backend/prisma/schema.prisma`; migrations live in `backend/prisma/migrations`.
- The Phase 0 baseline migration is intentionally empty of domain data. Phase 1 adds `users`, `refresh_tokens`, `password_reset_tokens`, `roles`, `permissions`, `user_roles`, and `role_permissions` in a separate migration. All tables follow UUID PKs, snake_case identifiers, and `created_at`/`updated_at`; users also have `deleted_at`.
- All queries are parameterized by Prisma. Access is available only through services/repositories.

## Redis architecture

- One Redis instance, two logical databases: cache (`0`) and queues (`1`). Validation rejects identical DB numbers.
- `RedisService` owns the cache connection; `QueueConnectionService` owns the BullMQ connection with `maxRetriesPerRequest: null` as required by blocking queue commands.
- `CacheService` provides typed JSON get/set/delete/exists with key prefixing. Business caching is added later.

## Queue architecture

- `QueueRegistryService` registers typed queues for email, notifications, reminders, reports, imports, and scheduler with centralized retry/backoff defaults.
- Producers receive a queue from the registry. Consumers are registered through `WorkerManagerService.registerProcessor`; Phase 1 originally registered the email password-reset processor and left Phase 2+ queues without processors. Later processors are recorded in their phase documents; current status is authoritative in `PHASE-1-2-RELEASE-READINESS.md`.
- The worker entry point monitors queue counts, propagates correlation IDs into job contexts, logs failed jobs, and closes workers/connections on shutdown.
- Phase 1 uses the cache Redis database for access-token blacklist, login-failure counters, lockouts and endpoint rate limits. Queue Redis remains reserved for BullMQ.

## Extraction readiness

Each module can later become a microservice because it depends on injected services/events rather than peer repositories. HTTP contracts are documented in Swagger, and infrastructure concerns are centralized.
