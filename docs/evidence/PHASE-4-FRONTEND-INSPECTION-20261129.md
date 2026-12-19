# Phase 4 frontend inspection

**Timestamp:** 2026-11-29 \n**Scope:** read-only pre-implementation inspection of existing frontend architecture and Phase 4 integration seams.

## Existing state

- Reports, global search and Settings are **not implemented** in the frontend. There is no reports route, search service/hook/palette, or settings route.
- Project task search and Kanban quick-filter-compatible filtering already exist in `components/projects/project-detail-view.tsx` using server-side `ListTasksQuery.search`; they will be extended to call the dedicated Phase 4 Search endpoints rather than duplicated.
- The authenticated route group is `frontend/src/app/(app)`; pages are thin server wrappers that render client views. Dynamic params use Next 15 `Promise` style.
- Existing navigation is `frontend/src/lib/constants.ts` + `components/layout/sidebar.tsx`. The navbar integration point is `components/layout/topbar.tsx`, which currently has no search trigger.
- Existing chart architecture consists of hand-built accessible SVG components:
  - `components/charts/bar-chart.tsx`
  - `components/charts/line-chart.tsx`
- No charting library, command palette library, tabs primitive or theme provider is installed. Phase 4 will reuse existing primitives and add only the minimal accessible components needed.
- Data conventions: axios only in `services/`, envelope parsing through `services/envelope.ts`, TanStack Query hooks in `hooks/`, query keys in `hooks/query-keys.ts`, and BFF catch-all proxies under `app/api`.
- Form conventions: React Hook Form + `zodResolver` for persisted forms, as in `components/profile/profile-view.tsx`; Zod schemas live in `schemas/`.
- Theme is CSS-variable based in `app/globals.css` with `[data-theme='dark']` support in `tailwind.config.ts`; no persisted preference exists yet.
- Permission gating uses `useAuth().can(...)`, backed by `lib/permissions.ts`; future Phase 4 keys are already present in the backend catalog but are not yet enabled.
- Tests use Jest + Testing Library (`frontend/tests/`) and Playwright (`e2e/phase-1.spec.ts`, `phase-2.spec.ts`, `phase-3.spec.ts`). No Phase 4 spec existed before implementation.

## Planned integration points

| Feature  | Reuse                                                                                                                                     | New Phase 4 surface                                                                                                |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Reports  | `components/dashboard/dashboard-view.tsx`, chart components, `services/api-client.ts`, projects BFF proxy                                 | `(app)/projects/[projectId]/reports/page.tsx`, report view, schema/type/service/hook/query keys, reports BFF proxy |
| Search   | `components/layout/topbar.tsx`, notification popover accessibility pattern, `components/ui/dialog.tsx`, existing project/task filter bars | search palette/trigger, search service/hook/schema/type/query keys, search BFF route                               |
| Settings | `components/profile/profile-view.tsx`, form primitives, permissions gating                                                                | `(app)/settings/page.tsx`, tabbed settings view, settings schema/type/service/hook/query keys, settings BFF route  |

No application file was changed by this inspection.
