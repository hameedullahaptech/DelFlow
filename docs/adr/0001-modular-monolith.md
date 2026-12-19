# ADR 0001: Modular monolith with separate frontend and backend applications

- Status: Accepted (Phase 0)
- Context: The roadmap requires business domains that can later become microservices, but Phase 0 must avoid microservice complexity.
- Decision: Build one NestJS API with isolated modules and one Next.js application. Modules communicate through injected services or domain events and never import peer repositories.
- Consequences: Fast local development and one deployment unit per application; extraction later requires replacing in-process calls with network contracts, not rewriting business logic.
