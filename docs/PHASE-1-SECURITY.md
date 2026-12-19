# Phase 1 security design

## Trust boundaries

The browser talks only to the Next.js BFF. Server-side route handlers talk to the NestJS API over the
internal network and attach the bearer access token from an HttpOnly cookie. Authorization decisions
are always made by the backend from current database state; hiding controls in the UI is cosmetic.

```text
Browser ── cookies + CSRF header ──> Next.js BFF ── Bearer JWT ──> NestJS API
                                                                  ├─ PostgreSQL
                                                                  ├─ Redis
                                                                  └─ BullMQ → worker → SMTP/dev inbox
```

## Session storage and cookies

| Cookie            | Contents                   | Attributes                                                  |
| ----------------- | -------------------------- | ----------------------------------------------------------- |
| `delflow_access`  | 15-minute access JWT       | HttpOnly, SameSite=Lax, Secure in production, path `/`      |
| `delflow_refresh` | Opaque refresh token       | HttpOnly, SameSite=Lax, Secure in production, 7-day max age |
| `delflow_csrf`    | Random double-submit token | readable, SameSite=Lax, Secure in production                |

No token is stored in localStorage, sessionStorage, or a client-visible Zustand store. Mutating BFF
requests must send the readable CSRF token in `x-csrf-token`; the BFF compares it with the cookie in
constant time before proxying the request. Failed refresh clears all three cookies.

Refresh is single-flight inside the BFF process. The stored refresh token hash/cookie is compared
after refresh so a token rotated in another tab invalidates the stale tab instead of creating parallel
sessions. If a server-rendered protected page starts with an expired access cookie, the
`SessionRefreshGate` asks the BFF `/auth/me` route to refresh, then re-renders the layout so the new
cookies are available to server components. If recovery fails, the browser is redirected to `/login`.

## Credential handling

- Passwords are hashed with `bcryptjs` cost 12 by default. The cost is configurable only within 4–16.
- Login, create-user, and reset-password DTOs enforce the same password policy: at least 8 characters
  with upper/lower case and a digit.
- Refresh and reset tokens are high-entropy random values. Only their SHA-256 hashes are persisted,
  so a database disclosure does not reveal usable tokens.
- Access JWTs are HS256 with `iss`, `aud`, `sub`, `email`, `jti`, and `exp`. Verification pins the
  algorithm and issuer/audience.
- Login returns the same `401 Invalid email or password` for unknown users, wrong passwords, inactive
  users, and soft-deleted users.
- Forgot-password always returns the same generic message whether or not the account exists. Queue
  failure is logged without a token and does not change the response.
- Reset tokens are UUID v4, expire after 15 minutes, and are consumed atomically in a transaction that
  also changes the password and revokes active refresh sessions.

## Abuse controls

- Global guard order is `RateLimitGuard` → `JwtAuthGuard` → `PermissionsGuard`.
- `@Public()` bypasses authentication and RBAC but not explicit rate limits.
- Login is limited to five attempts per source IP per minute; failed credentials are additionally
  counted per normalized email and trigger a 423 lockout after five failures in 15 minutes. Successful
  login clears the counters.
- Refresh, logout, forgot-password, and reset-password each have endpoint-specific Redis counters.
- When Redis is unavailable, authentication endpoints fail closed with `503` rather than bypassing
  rate limiting.
- `RATE_LIMIT_DEV_MULTIPLIER` may relax endpoint limits in non-production only (default `1`); production
  always applies the literal decorator limits. This exists so browser E2E suites can exercise several
  sign-ins from one IP without weakening production controls.
- The access-token blacklist is keyed by `jti` and uses the token's remaining lifetime as TTL.

## Authorization

- `PermissionsGuard` reads `@RequirePermissions()` metadata and requires every listed permission.
- Effective permissions are the union of all permissions attached to the user's assigned roles and
  are recalculated per request. Role/permission revocation takes effect immediately.
- `/auth/me` and `/users/me` require authentication only; no RBAC permission is needed.
- System roles cannot be modified or deleted. The last active super admin cannot be disabled,
  soft-deleted, or have the role removed. Self-assignment of `super_admin` is rejected.
- DTO validation uses `whitelist: true` and `forbidNonWhitelisted: true`, preventing mass assignment
  of `email`, `isActive`, role lists, or internal timestamps.

## Logging and audit

- Structured JSON logs include correlation IDs and never include passwords, raw tokens, token hashes,
  reset links, stack traces, or full SMTP errors.
- `AuthAuditService` emits a small allow-listed set of `type: "audit"` events for login, lockout,
  rotation/replay, logout, password reset, user administration, and role changes. This is not the
  Phase 3 Activity Logs feature.
- Failed jobs are logged with queue name, job ID, and a truncated reason. The SMTP adapter returns a
  generic `503` instead of leaking transport errors.

## Development email delivery

When SMTP is not configured outside production, `EmailService` selects the Redis-backed development
inbox adapter (enabled by `ENABLE_DEV_MAIL_INBOX=true`) and logs an explicit warning that delivery is
simulated and no email was sent. In production,
missing SMTP configuration is a startup error. Real SMTP delivery is not claimed without configured
credentials and a verified transport.
