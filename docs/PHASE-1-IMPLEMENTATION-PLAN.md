# DelFlow Phase 1 implementation plan

## Scope and source of truth

This plan implements Phase 1 of the DelFlow SRS/TDD (`docs/SRS-TDD.md`) inside the verified Phase 0 foundation. Phase 1 is limited to:

1. Authentication.
2. Users management.
3. Roles management.
4. Permissions / RBAC.

Projects, project membership, tasks, comments, attachments, notification inbox, dashboard business metrics, reports, global search, activity feed, and settings are explicitly out of scope. No placeholder or fake implementations for those modules will be added.

The existing Phase 0 architecture remains unchanged in shape: Next.js 15 App Router frontend, NestJS 11 modular monolith, Prisma 6/PostgreSQL, Redis plus BullMQ, pnpm workspaces, Jest, Swagger, structured logs, correlation IDs, Helmet, CORS, and global response/error envelopes.

## Backend modules

| Module                                    | Responsibility                                                                                                                                                   |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AuthModule`                              | Login, logout, refresh rotation/replay protection, forgot/reset password, current user, JWT issuance/verification, access-token blacklist, failed-login lockout. |
| `UsersModule`                             | Paginated/filtered user listing, detail, admin create/update/deactivate/soft-delete, own profile read/update, safe user serialization.                           |
| `RolesModule`                             | Role listing, custom role create/update/delete, permission attachment, role assignment/removal, system-role protection, last-super-admin protection.             |
| `PermissionsModule`                       | Static permission catalog, deterministic seed, permission listing, effective-permission resolution.                                                              |
| `EmailModule`                             | Password-reset job production, BullMQ email processor, SMTP adapter, safe development adapter, professional HTML template.                                       |
| `AuthAuditModule` (internal service only) | Safe structured authentication/administrative audit events. A full Activity Logs module remains Phase 3.                                                         |

Cross-cutting additions:

- `JwtAuthGuard`, `PermissionsGuard`, `RedisRateLimitGuard`.
- `@Public()`, `@RequirePermissions()`, `@CurrentUser()`, `@RateLimit()` decorators.
- Global guard ordering: rate limit → JWT authentication → permissions.
- Redis-backed access-token blacklist and login-failure counter.
- SHA-256 token hashing and bcrypt cost 12.
- Database transactions for refresh rotation, password reset, and role changes.

## Database changes

A new Prisma migration will add the Phase 1 tables without modifying the applied Phase 0 baseline migration:

- `users`, `refresh_tokens`, `password_reset_tokens`, `roles`, `permissions`, `user_roles`, `role_permissions`.

Conventions:

- UUID primary keys and foreign keys.
- `snake_case` table/column mapping.
- `created_at`/`updated_at` with Prisma `@updatedAt`.
- `deleted_at` on users only; no hard delete.
- Composite primary keys for `user_roles` and `role_permissions`.
- Unique constraints for user email, role name, permission key.
- Indexes on foreign keys, email, token hashes, expiry and soft-delete columns.
- Cascade on dependent token/relation rows; `SetNull` where historical relationships must be preserved.

Seeding is deterministic and idempotent:

- Static permission catalog using `module:action`.
- System roles `super_admin` and `member`.
- All permissions assigned to `super_admin`.
- Baseline permissions assigned to `member`.
- Explicit bootstrap-admin command using environment variables or interactive input; no default credentials.

## API endpoints

Authentication (public unless noted):

| Method | Path                           | Auth                      | Permission |
| ------ | ------------------------------ | ------------------------- | ---------- |
| POST   | `/api/v1/auth/login`           | Public                    | –          |
| POST   | `/api/v1/auth/logout`          | Required                  | –          |
| POST   | `/api/v1/auth/refresh`         | Public with refresh token | –          |
| POST   | `/api/v1/auth/forgot-password` | Public                    | –          |
| POST   | `/api/v1/auth/reset-password`  | Public with reset token   | –          |
| GET    | `/api/v1/auth/me`              | Required                  | –          |

Users:

| Method | Path                           | Auth     | Permission     |
| ------ | ------------------------------ | -------- | -------------- |
| GET    | `/api/v1/users`                | Required | `users:read`   |
| GET    | `/api/v1/users/:id`            | Required | `users:read`   |
| POST   | `/api/v1/users`                | Required | `users:create` |
| PATCH  | `/api/v1/users/:id`            | Required | `users:update` |
| DELETE | `/api/v1/users/:id`            | Required | `users:delete` |
| GET    | `/api/v1/users/me`             | Required | –              |
| PATCH  | `/api/v1/users/me`             | Required | –              |
| POST   | `/api/v1/users/:id/deactivate` | Required | `users:update` |
| POST   | `/api/v1/users/:id/reactivate` | Required | `users:update` |

Roles:

| Method | Path                               | Auth     | Permission     |
| ------ | ---------------------------------- | -------- | -------------- |
| GET    | `/api/v1/roles`                    | Required | `roles:read`   |
| POST   | `/api/v1/roles`                    | Required | `roles:create` |
| PATCH  | `/api/v1/roles/:id`                | Required | `roles:update` |
| DELETE | `/api/v1/roles/:id`                | Required | `roles:delete` |
| POST   | `/api/v1/roles/:id/assign/:userId` | Required | `roles:assign` |
| DELETE | `/api/v1/roles/:id/assign/:userId` | Required | `roles:assign` |

Permissions:

| Method | Path                  | Auth     | Permission   |
| ------ | --------------------- | -------- | ------------ |
| GET    | `/api/v1/permissions` | Required | `roles:read` |

All endpoints include Swagger operation metadata, DTOs, success/error responses, and use the global `{statusCode,data,requestId,timestamp}` / error envelope.

## Frontend pages and authentication flow

Routes:

- `/login`, `/forgot-password`, `/reset-password` in the unauthenticated `(auth)` group.
- `/profile`, `/users`, `/roles` in the protected `(app)` group.

Authentication is implemented through a Next.js BFF:

- Browser receives HttpOnly, Secure (in production), SameSite cookies from Next.js route handlers.
- Access and refresh tokens never enter browser JavaScript or localStorage.
- Server-side calls from the BFF use native `fetch` (the Phase 0 Axios dependency is retained but not required for the BFF proxy) and attach the access token to the NestJS API.
- Expired access tokens trigger a single-flight refresh through `/api/auth/refresh`; server-rendered protected pages recover via `SessionRefreshGate` when the access cookie has expired.
- Failed refresh clears session state and redirects to `/login`.
- CSRF uses a double-submit token: a readable `delflow_csrf` cookie plus `x-csrf-token` header required on every mutating BFF request.
- Server-side route protection checks the session cookie; backend remains authoritative for all authorization.

Pages use React Hook Form + Zod, TanStack Query for server state, Zustand only for global UI state, existing Shadcn-style UI primitives, skeleton/empty/error states, toasts, confirmation dialogs, responsive layouts, pagination, filters, and accessible error messages.

## Security requirements

- bcrypt cost 12; SHA-256 refresh/reset token hashes.
- JWT `jti`, subject, 15-minute expiry; 7-day refresh expiry.
- Single-use refresh tokens with rotation and replay detection.
- Redis access-token blacklist keyed by `jti` with remaining-lifetime TTL.
- Five failed logins per normalized email within 15 minutes → 423 lockout for 15 minutes; success resets counter.
- Generic forgot-password response; reset token never logged; single-use 15-minute UUID v4 reset token.
- Redis-backed rate limiting on authentication endpoints.
- DTO validation, whitelisting and forbidden-property rejection to prevent mass assignment.
- No password hashes, tokens, secrets, stacks, or raw reset links in responses/logs.
- Ownership checks for profile endpoints; IDOR cannot expose another user.
- Union of permissions from all active roles, resolved from current database state.
- Frontend action hiding is cosmetic only; backend enforcement is mandatory.

## Testing strategy and traceability

| Requirement area               | Backend tests                                        | Frontend tests                                        | Integration/E2E                     |
| ------------------------------ | ---------------------------------------------------- | ----------------------------------------------------- | ----------------------------------- |
| Login/lockout/me               | `auth.service.spec.ts`                               | `login.test.tsx`                                      | E2E Journey 5                       |
| Refresh rotation/replay/logout | `auth.service.spec.ts`                               | `session.test.ts`                                     | integration auth spec               |
| Forgot/reset password          | `auth.service.spec.ts`, `email.service.spec.ts`      | `forgot-password.test.tsx`, `reset-password.test.tsx` | E2E Journey 4                       |
| Users CRUD/profile             | `users.service.spec.ts`                              | `users.test.tsx`, `profile.test.tsx`                  | E2E Journey 2                       |
| Roles/assignment/RBAC          | `roles.service.spec.ts`, `permissions.guard.spec.ts` | `roles.test.tsx`                                      | E2E Journey 3                       |
| Security                       | `security.spec.ts`                                   | unauthorized visibility tests                         | security integration spec           |
| Database/seed                  | seed idempotency verification                        | –                                                     | isolated PostgreSQL migration check |
| Quality                        | Jest coverage on `*.service.ts`                      | Jest component tests                                  | Playwright journeys                 |

Commands will include lint, format check, typecheck, unit tests, coverage, integration tests, security tests, Playwright E2E, Prisma validate/generate/migrate/seed, production builds, and live API/browser verification.

## Acceptance criteria

Phase 1 is accepted only when every Phase 1 checklist item in the master prompt is PASS or explicitly BLOCKED with evidence, all automated checks are executed, genuine failures are fixed and re-run, and no Phase 2 functionality has been introduced. Docker runtime and real SMTP delivery remain BLOCKED unless actually available; safe isolated alternatives will be used and reported transparently.
