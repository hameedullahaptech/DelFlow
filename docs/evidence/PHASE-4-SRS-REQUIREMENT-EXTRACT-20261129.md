# Phase 4 authoritative SRS requirement extract

**Source:** `C:\Users\Hameed ullah\Downloads\DelFlowSSD.docx.pdf`  
**Source SHA-256:** `976c270a7d6f5308d1e770980f6bb18be0195b208400d5fabe417a7c36b04c7e`  
**Verified decode:** `docs/evidence/PHASE-1-2-SRS-DIRECT-EXTRACT.txt`  
**Decode SHA-256:** `C4C49742A7F31D4F4E69E903EC2189F87BB6FE40F6F2F42E55AE554378AC52C7`

Line numbers refer to the verified decode. Requirement IDs are Phase 4 planning IDs derived from the SRS; the SRS itself does not number these requirements.

## Search

- `SRCH-01` (§2.14, lines 210–213): “Purpose: Global full-text search across projects/tasks/comments. Full design in Section 18.” The route table says `GET /search?q=` with permission `Authenticated`.
- `SRCH-02` (§6.6, lines 547–560): example `GET /api/v1/search?q=login&type=task,project`; grouped response contains `tasks[]` and `projects[]`.
- `SRCH-03` (§13, lines 662–664): a `reports` queue is a concern-specific BullMQ queue. This is relevant to the report export worker, not to search.
- `SRCH-04` (§18, lines 740–743): “Queries tasks.title/description and projects.name via PostgreSQL full-text search (tsvector/tsquery, GIN index from Section 4.9), scoped to entities the requesting user has access to (project membership join), returned as grouped results.”
- `SRCH-05` (§18, lines 746–749): project search is “pre-filtered to a single project_id — used by the in-project task filter bar”; task search is “restricted to tasks only, used by the Kanban board's quick-filter input.”
- `SRCH-06` (§18, lines 750–752): “Search results are cached per (userId, normalizedQuery) hash with a short 30-second TTL.”
- `SRCH-07` (§18, lines 753–758): `SearchModule` exposes a single `SearchService.search()` method; PostgreSQL FTS lives behind it so an Elasticsearch/OpenSearch implementation can replace the provider without controller or frontend changes.
- `SRCH-08` (§14, line 694): key pattern `search:{queryHash}`, TTL `30s`.

**Source inconsistency:** §2.14 explicitly includes comments, while §18's detailed query fields, §4.9's GIN expression, §6.6's `type` example and §6.6's response example only cover tasks and projects. §14's key omits the user dimension that §18 requires. Phase 4 will implement comment search because §2.14 is functional scope, use a user-scoped cache identity from §18, and record the detailed-design omission as an unresolved source inconsistency rather than silently choosing one section.

## Reports

- `RPT-01` (§2.15, lines 214–226): aggregate views for “burndown, workload-per-member, overdue tasks” exportable as CSV/PDF.
- `RPT-02` (§2.15, lines 217–220): user stories for task completion over time and CSV export; “Large exports (>1000 rows) are generated asynchronously via BullMQ and delivered as a downloadable file + notification when ready.”
- `RPT-03` (§2.15, line 224): `GET /projects/:id/reports/summary` — project summary metrics — project member; `POST /projects/:id/reports/export` — queue export job — project member; `GET /reports/exports/:jobId` — poll status/result — requesting user.
- `RPT-04` (§2.15, lines 225–226): derives from `tasks`, `audit_logs`; job status in `bullmq_jobs`.
- `RPT-05` (§4.14, lines 426–435): `bullmq_jobs` is the queryable audit/reporting mirror for job state; status enum `waiting`, `active`, `completed`, `failed`, `delayed`; unique `bullmq_job_id` and index on `(queue_name, status)`.
- `RPT-06` (§13, lines 656–661): slow PDF generation must be queued to avoid blocking HTTP latency.
- `RPT-07` (§13, line 689): report generation in the `reports` queue “Streams query results to CSV/PDF, uploads to object storage, notifies user.”
- `RPT-08` (§7, line 587): Reports page `/projects/:id/reports` uses “Charts + export”, `ReportFilterForm`, TanStack Query and Zod on the filter form.

## Settings

- `SET-01` (§2.16, lines 227–231): application/workspace-level configuration for “notification preferences, theme, defaults”; `GET /settings/me` and `PATCH /settings/me` authenticated; `GET /settings/system` requires `settings:read`; `PATCH /settings/system` requires `settings:update`.
- `SET-02` (§4.17, lines 445–449): `settings` table with `scope` `'user'`/`'system'`, nullable `user_id`, `key varchar(100)`, JSONB `value`, timestamptz timestamps and unique `(scope, user_id, key)`.
- `SET-03` (§5 Prisma excerpt, lines 477–480): `Setting` model with nullable `User` relation and cascade delete.
- `SET-04` (§7, line 587): Settings page `/settings` uses `SettingsForm`, Tabs, `GET/PATCH /settings/me`, React Hook Form and a Zod schema per tab.

## Cross-cutting

- `DB-00` (§4, lines 288–292): UUID primary keys, `created_at`/`updated_at`, soft delete where rows must be recoverable/auditable.
- `API-01` (§6, lines 481–485): routes are prefixed `/api/v1`; Bearer auth unless public.
- `API-02` (§6.7, lines 561–571): standard error envelope with `statusCode`, `message`, `error`, `path`, `timestamp` and `details[]`.
- `API-03` (§6.8, lines 574–581): §2 is the single source of truth for the route list; §6 documents shapes.
- `BE-01`–`BE-06` (§10, lines 603–618): config centralization, domain-free `common/`, single `PrismaService`, events/listeners seam, queues/workers split, self-contained modules.
- `FE-01`–`FE-04` (§11, lines 621–630): `(app)`/`(auth)` route groups, axios only in `services/`, Zod schemas as form shape source, Zustand only for genuinely global client state.
- `PH-04` (§12, lines 644–646): Phase 4 is `Insight Layer` with exactly Reports, Search and Settings.
- `MQ-01`–`MQ-08` (§13, lines 652–689): one queue per concern, matching workers, attempts 5 with exponential backoff delay 2000, final failure recording, DLQ, delayed/scheduled jobs, and separate queue/cache Redis DB indexes.
- `RED-01`–`RED-08` (§14, lines 690–694): cache/blacklist/throttle/BullMQ/search/statistics key patterns; leaderboard not applicable.
- `CS-01`–`CS-11` (§20, lines 774–777): kebab-case folders/files, PascalCase components, plural kebab-case routes, snake_case DB naming, Conventional Commits, short-lived branches, typed exceptions, DTO validation mirrored by Zod, Swagger decorators on every controller method, and comments that explain why.

## Inherited status wording that must remain truthful

- Phase 1: independent audit `NOT ACCEPTED — BLOCKED`; functional/security implementation `PARTIALLY ACCEPTED`; release `BLOCKED`.
- Phase 2: functional implementation `ACCEPTED` on disposable local stack; overall SRS implementation `PARTIALLY ACCEPTED`; release `BLOCKED`.
- Phase 3: implementation `ACCEPTED ON DISPOSABLE LOCAL STACK`, with `CH-04`, `CH-05`, `SCH-02`, `DASH-03` as `PARTIALLY VERIFIED`; release `BLOCKED`.
- Historical Phase 1/2/3 records said Phase 4 was `NOT IMPLEMENTED` or `ON HOLD — AWAITING EXPLICIT USER APPROVAL`. The current owner authorization is new and dated 2026-11-29; it does not retroactively change those records.
- `E:\DelFlow` is not a Git repository; no commit, push, PR, review state or signing state exists.
