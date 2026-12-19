-- Phase 4 Insight Layer: report export metadata, settings and PostgreSQL FTS.
-- Forward-only migration. Applied migrations are never edited.

ALTER TYPE "notification_type" ADD VALUE IF NOT EXISTS 'report_ready';

-- Requester-scoped report export metadata. Authoritative queue state remains in bullmq_jobs.
CREATE TABLE "report_exports" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "format" VARCHAR(10) NOT NULL,
    "status" "job_status" NOT NULL DEFAULT 'waiting',
    "filters" JSONB NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "row_count" INTEGER NULL,
    "file_key" TEXT NULL,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "requested_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ NULL,
    "error_message" TEXT NULL,
    CONSTRAINT "report_exports_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "report_exports_user_id_idempotency_key_key"
    ON "report_exports" ("user_id", "idempotency_key");
CREATE INDEX "report_exports_user_id_requested_at_idx"
    ON "report_exports" ("user_id", "requested_at");
CREATE INDEX "report_exports_project_id_status_idx"
    ON "report_exports" ("project_id", "status");

ALTER TABLE "report_exports"
    ADD CONSTRAINT "report_exports_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "report_exports"
    ADD CONSTRAINT "report_exports_project_id_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- SRS 4.17 settings. The composite unique index covers user rows; PostgreSQL treats
-- multiple NULL user_ids as distinct, so system keys get an explicit partial index.
CREATE TABLE "settings" (
    "id" UUID NOT NULL,
    "scope" VARCHAR(20) NOT NULL,
    "user_id" UUID NULL,
    "key" VARCHAR(100) NOT NULL,
    "value" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "settings_scope_user_id_key_key"
    ON "settings" ("scope", "user_id", "key");
CREATE UNIQUE INDEX "settings_system_key_unique_idx"
    ON "settings" ("key") WHERE "scope" = 'system';
CREATE INDEX "settings_user_id_idx" ON "settings" ("user_id");

ALTER TABLE "settings"
    ADD CONSTRAINT "settings_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "settings"
    ADD CONSTRAINT "settings_scope_check"
    CHECK ("scope" IN ('user', 'system'));
ALTER TABLE "settings"
    ADD CONSTRAINT "settings_system_user_null_check"
    CHECK ("scope" <> 'system' OR "user_id" IS NULL);

-- SRS 4.9/18 full-text search. Expressions match the parameterized websearch_to_tsquery
-- expressions in the Postgres search provider exactly.
CREATE INDEX "tasks_search_gin_idx"
    ON "tasks" USING GIN (to_tsvector('english', coalesce("title", '') || ' ' || coalesce("description", '')));
CREATE INDEX "projects_search_gin_idx"
    ON "projects" USING GIN (to_tsvector('english', coalesce("name", '')));
CREATE INDEX "task_comments_search_gin_idx"
    ON "task_comments" USING GIN (to_tsvector('english', coalesce("content", '')));
