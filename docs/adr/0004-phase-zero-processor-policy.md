# ADR 0004: No business processors or domain tables in Phase 0

- Status: Accepted (Phase 0)
- Context: Queue and database foundations must be ready, but fabricating jobs/tables would create misleading code and premature schema coupling.
- Decision: Register queue names, retry defaults, failed-job handling, and a worker health monitor without job processors. Keep the initial Prisma migration free of business tables and document naming conventions for later phases.
- Consequences: The worker process is real and observable but performs no business work; each future phase owns its processors and migrations.
