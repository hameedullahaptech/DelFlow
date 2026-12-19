# Phase 4 dependency availability inspection

**Timestamp:** 2026-11-29  
**Purpose:** determine whether Phase 4 CSV/PDF export and charts can be implemented without introducing unnecessary new runtime dependencies.

## Backend

`backend/package.json` has no CSV writer, PDF writer, Excel writer or HTML-to-PDF runtime dependency. Available relevant dependencies include Handlebars (template rendering), BullMQ, Prisma, NestJS, class-validator/class-transformer and the existing storage abstraction dependencies.

Phase 4 will therefore use a small, deterministic in-repo CSV serializer and a minimal text PDF writer rather than adding an unrequested product dependency. Generated files will be stored through the existing object-storage abstraction.

## Frontend

`frontend/package.json` has no charting library. Available relevant dependencies include Lucide icons, TanStack Query, React Hook Form, Zod, Axios, Tailwind CSS and shadcn/UI-style Radix primitives. The existing dashboard chart architecture will be reused rather than adding a second design system or chart dependency.
