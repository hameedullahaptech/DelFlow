-- Phase 3 engagement layer: notifications, durable audit records and BullMQ job metadata.
-- Forward-only and additive. Existing tables and data are untouched.

CREATE TYPE "notification_type" AS ENUM (
  'task_assigned',
  'task_status_changed',
  'comment_mention',
  'due_soon',
  'project_invite'
);

CREATE TYPE "job_status" AS ENUM ('waiting', 'active', 'completed', 'failed', 'delayed');

CREATE TABLE "notifications" (
  "id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "type" "notification_type" NOT NULL,
  "payload" jsonb NOT NULL,
  "is_read" boolean NOT NULL DEFAULT false,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "audit_logs" (
  "id" uuid NOT NULL,
  "user_id" uuid,
  "project_id" uuid,
  "module" varchar(50) NOT NULL,
  "action" varchar(50) NOT NULL,
  "entity_id" uuid NOT NULL,
  "old_data" jsonb,
  "new_data" jsonb,
  "ip_address" varchar(45),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "bullmq_jobs" (
  "id" uuid NOT NULL,
  "queue_name" varchar(100) NOT NULL,
  "bullmq_job_id" varchar(200) NOT NULL,
  "status" "job_status" NOT NULL,
  "payload" jsonb NOT NULL,
  "result" jsonb,
  "error" text,
  "attempts_made" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "bullmq_jobs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "notifications_user_id_is_read_created_at_idx"
  ON "notifications" ("user_id", "is_read", "created_at" DESC);
CREATE INDEX "notifications_user_id_created_at_idx"
  ON "notifications" ("user_id", "created_at" DESC);

CREATE INDEX "audit_logs_module_entity_id_idx" ON "audit_logs" ("module", "entity_id");
CREATE INDEX "audit_logs_user_id_idx" ON "audit_logs" ("user_id");
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs" ("created_at" DESC);
CREATE INDEX "audit_logs_project_id_created_at_id_idx"
  ON "audit_logs" ("project_id", "created_at" DESC, "id" DESC);

CREATE UNIQUE INDEX "bullmq_jobs_bullmq_job_id_key" ON "bullmq_jobs" ("bullmq_job_id");
CREATE INDEX "bullmq_jobs_queue_name_status_idx" ON "bullmq_jobs" ("queue_name", "status");

ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "audit_logs"
  ADD CONSTRAINT "audit_logs_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
