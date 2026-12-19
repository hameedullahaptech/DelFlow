# Phase 1 API reference

Base URL: `http://localhost:4000/api/v1`. All successful responses use the global envelope
`{ statusCode, data, requestId, timestamp }`; all failures use
`{ statusCode, message, error, path, requestId, timestamp }`. Clients may supply `x-request-id`.

Swagger UI is available at `http://localhost:4000/api/docs`. The generated Phase 1 OpenAPI document is
committed at `docs/api/phase-1-openapi.json` and can be regenerated with
`pnpm --filter @delflow/backend openapi:generate`.

## Authentication

Protected endpoints require `Authorization: Bearer <accessToken>`. Access tokens are HS256 JWTs with
`sub`, `email`, `jti`, `iss`, `aud`, and a 15-minute expiry. Refresh tokens are opaque 256-bit values;
only their SHA-256 hashes are stored.

| Method | Path                    | Auth                       | Request                                 | Success data                            |
| ------ | ----------------------- | -------------------------- | --------------------------------------- | --------------------------------------- |
| POST   | `/auth/login`           | Public, rate limited       | `{ email, password }`                   | `{ tokens, user }`                      |
| POST   | `/auth/refresh`         | Public, rate limited       | `{ refreshToken }`                      | `{ tokens, user }`                      |
| POST   | `/auth/logout`          | Bearer                     | `{ refreshToken }`                      | `{ message }`                           |
| POST   | `/auth/forgot-password` | Public, rate limited       | `{ email }`                             | `{ message }` (generic)                 |
| POST   | `/auth/reset-password`  | Public, rate limited       | `{ token, password, confirmPassword? }` | `{ message }`                           |
| GET    | `/auth/me`              | Bearer, no RBAC permission | –                                       | current user with effective permissions |

`tokens` is `{ accessToken, refreshToken, expiresIn: 900, tokenType: "Bearer" }`. `user` is
`{ id, email, firstName, lastName, roles: string[], permissions: string[] }`. Passwords and hashes are
never serialized.

### Status codes

- `400`: validation failure, mismatched reset confirmation, invalid/expired reset token, or a protected role change.
- `401`: invalid credentials, invalid/expired/revoked access token, or invalid/expired/replayed refresh token.
- `403`: insufficient permissions or a protected self-assignment.
- `404`: referenced user/role does not exist.
- `423`: five failed logins for one normalized email within 15 minutes.
- `429`: endpoint rate limit exceeded.
- `503`: rate limiter unavailable; authentication is rejected rather than allowed unprotected.

## Users

All user endpoints require a bearer token. `users:read`, `users:create`, `users:update`, and `users:delete`
are enforced by `PermissionsGuard`. `/users/me` requires authentication but no additional permission.

| Method | Path                    | Permission     | Notes                                                    |
| ------ | ----------------------- | -------------- | -------------------------------------------------------- |
| GET    | `/users/me`             | –              | Current profile plus effective permissions               |
| PATCH  | `/users/me`             | –              | Name, avatar, timezone; email and `isActive` are ignored |
| GET    | `/users`                | `users:read`   | `page`, `pageSize`, `search`, `isActive`                 |
| GET    | `/users/:id`            | `users:read`   | UUID path parameter                                      |
| POST   | `/users`                | `users:create` | Creates with `member` role                               |
| PATCH  | `/users/:id`            | `users:update` | Email is immutable; timezone is an IANA name             |
| POST   | `/users/:id/deactivate` | `users:update` | Rejects disabling the last active super admin            |
| POST   | `/users/:id/reactivate` | `users:update` | –                                                        |
| DELETE | `/users/:id`            | `users:delete` | Soft delete and token revocation                         |

`GET /users` returns `{ items, total, page, pageSize }`. Each item contains only safe fields:
`id`, `email`, `firstName`, `lastName`, `avatarUrl`, `timezone`, `isActive`, `lastLoginAt`,
`createdAt`, `updatedAt`, and `roles`.

## Roles and permissions

| Method | Path                        | Permission     |
| ------ | --------------------------- | -------------- |
| GET    | `/roles`                    | `roles:read`   |
| POST   | `/roles`                    | `roles:create` |
| PATCH  | `/roles/:id`                | `roles:update` |
| DELETE | `/roles/:id`                | `roles:delete` |
| POST   | `/roles/:id/assign/:userId` | `roles:assign` |
| DELETE | `/roles/:id/assign/:userId` | `roles:assign` |
| GET    | `/permissions`              | `roles:read`   |

Role names must be lowercase `snake_case`, 2–50 characters. System roles (`super_admin`, `member`)
cannot be modified or deleted. A user cannot assign `super_admin` to themselves, and the last active
super admin cannot be removed or disabled.

A role response is
`{ id, name, description, isSystem, permissions: string[], userCount, createdAt, updatedAt }`.
Effective permissions are the union of permissions attached to every assigned role and are resolved
from the database on each authenticated request.

## Development email inbox

`GET /api/v1/email/dev-messages/latest?email=<address>` returns the last simulated password-reset
message when `NODE_ENV !== production` and `ENABLE_DEV_MAIL_INBOX=true`. It is public by design for
local E2E tests and returns `404` otherwise. The message contains no credentials other than the reset
link intended for that local test account.

## Next.js BFF endpoints

The browser never calls the NestJS API directly for Phase 1 sessions. The frontend exposes
`/api/auth/login`, `/api/auth/logout`, `/api/auth/refresh`, `/api/auth/me`, `/api/auth/csrf`, plus
server-side proxy routes for `/api/profile`, `/api/users`, `/api/roles`, and `/api/permissions`.
Mutating BFF routes require `x-csrf-token` to match the readable `csrf_token` cookie. Access and
refresh tokens are kept in HttpOnly cookies.
