# Business modules

Each future domain gets its own directory here (for example `projects`, `tasks`, `notifications`) with controllers, services, DTOs, and domain events. Modules never import peer Prisma repositories; they use injected services from this shared infrastructure.
