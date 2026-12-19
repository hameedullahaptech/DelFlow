# API documentation

Interactive Swagger UI is served by the API at `http://localhost:4000/api/docs` when `NODE_ENV` allows local access. The OpenAPI JSON document is available at `/api/docs-json`.

Base URL: `http://localhost:4000/api/v1`

## Health

`GET /health`

Returns a wrapped success envelope:

```json
{
  "statusCode": 200,
  "data": {
    "status": "ok",
    "appName": "DelFlow",
    "environment": "development",
    "version": "0.1.0",
    "uptimeSeconds": 42,
    "timestamp": "2026-01-01T00:00:00.000Z",
    "checks": {
      "database": { "status": "up", "responseTimeMs": 1 },
      "redis": { "status": "up", "responseTimeMs": 1 },
      "queue": { "status": "up", "responseTimeMs": 1 }
    }
  },
  "requestId": "uuid-or-client-supplied-id",
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

A dependency failure changes `data.status` to `degraded` and the dependency's `status` to `down` with a generic `error` string. Connection strings, passwords, and driver errors are never included.

Errors use:

```json
{
  "statusCode": 400,
  "message": "Validation failed",
  "error": "Bad Request",
  "path": "/api/v1/example",
  "requestId": "uuid-or-client-supplied-id",
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

Clients may send `x-request-id`; the API echoes it in the response header and includes it in logs.

## Phase 1

Authentication, users, roles, permissions, and the development mail inbox are documented in
`docs/PHASE-1-API.md`. The generated machine-readable contract is
`docs/api/phase-1-openapi.json`; regenerate it from the actual Swagger document with
`pnpm --filter @delflow/backend openapi:generate`.
