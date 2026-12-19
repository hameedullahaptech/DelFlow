-- Forward-only refinement for Phase 3 audit scoping and job replay metadata.
-- No existing row or table is dropped, reset or rewritten.

ALTER TABLE "audit_logs" ADD COLUMN "task_id" uuid;
ALTER TABLE "audit_logs" ADD COLUMN "request_id" varchar(128);

CREATE INDEX "audit_logs_task_id_created_at_id_idx"
  ON "audit_logs" ("task_id", "created_at" DESC, "id" DESC);

ALTER TABLE "bullmq_jobs" ADD COLUMN "job_name" varchar(200);
ALTER TABLE "bullmq_jobs" ADD COLUMN "retried_at" timestamptz;

UPDATE "bullmq_jobs" SET "job_name" = 'unknown' WHERE "job_name" IS NULL;

ALTER TABLE "bullmq_jobs" ALTER COLUMN "job_name" SET NOT NULL;
