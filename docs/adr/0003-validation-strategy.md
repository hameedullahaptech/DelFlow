# ADR 0003: class-validator on the backend, Zod on the frontend

- Status: Accepted (Phase 0)
- Context: Both applications need runtime validation with strict TypeScript, but each ecosystem has a natural tool.
- Decision: Backend DTOs and environment variables use class-validator/class-transformer with NestJS's global `ValidationPipe`. Frontend forms and API response parsing use reusable Zod schemas.
- Consequences: Validation errors are consistent with NestJS conventions on the API and type-safe on the client; duplicated business rules are avoided by keeping validation at boundaries.
