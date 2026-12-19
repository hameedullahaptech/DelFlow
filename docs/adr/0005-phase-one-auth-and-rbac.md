# ADR 0005: Phase 1 authentication and RBAC

## Status

Accepted for Phase 1.

## Context

Phase 0 deliberately deferred authentication and domain authorization. Phase 1 requires login,
session renewal, password reset, user administration, custom roles, and permission enforcement without
introducing Phase 2 business domains. The existing frontend is a Next.js App Router application and
the backend is a stateless NestJS API with Redis, PostgreSQL, and BullMQ.

## Decisions

1. **BFF-owned sessions.** Next.js route handlers hold access and refresh tokens in HttpOnly cookies.
   Browser JavaScript never receives a token. A readable CSRF cookie and `x-csrf-token` header protect
   mutating BFF routes.
2. **Access JWT plus opaque refresh token.** Access tokens are short-lived HS256 JWTs with `jti`;
   refresh tokens are random opaque strings whose SHA-256 hashes are persisted. Rotation marks the
   presented token used and inserts a replacement in one transaction; replay revokes the session
   family.
3. **Redis for abuse controls.** Access-token blacklist, login-failure counters, lockouts, and
   endpoint rate limits use the existing cache Redis database. Authentication fails closed when the
   limiter is unavailable.
4. **Central permission catalog.** Permissions are static `module:action` strings seeded
   idempotently. `super_admin` receives all permissions; `member` receives baseline read permissions.
   Effective permissions are a database-backed union across roles on every request.
5. **Global guards with explicit public routes.** `RateLimitGuard`, `JwtAuthGuard`, and
   `PermissionsGuard` are registered globally. `@Public()` marks health, login, refresh, password
   reset, and the development mail route. `/auth/me` intentionally remains authenticated but has no
   permission requirement.
6. **Safe bootstrap.** No administrator or password is seeded. A dedicated command accepts values from
   environment variables or an interactive hidden password prompt.
7. **Simulated development mail.** Without SMTP outside production, password-reset mail is captured in
   an in-memory development inbox and the logs explicitly state that delivery was simulated.
8. **Minimal audit surface.** Phase 1 emits allow-listed structured auth/admin audit events only; the
   full Activity Logs module remains Phase 3.

## Consequences

- Browser-side code cannot exfiltrate session tokens through localStorage or application JavaScript.
- The BFF introduces server-side refresh coordination and CSRF handling that must stay in sync with
  backend cookie lifetimes and token rotation.
- Role or permission changes take effect on the next API request because permissions are not cached in
  the JWT or frontend session.
- Docker and real SMTP delivery remain environment-dependent; local verification uses isolated
  PostgreSQL, an ephemeral Redis server, and the explicitly simulated development mail adapter.
- Phase 2 modules are not introduced by this decision.
