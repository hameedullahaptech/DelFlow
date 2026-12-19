-- Forward-only refinement: retain an internal, non-exposed replay payload.
-- The public admin API continues to return only the redacted payload.
-- No existing row or table is dropped, reset or rewritten.

ALTER TABLE "bullmq_jobs" ADD COLUMN "replay_payload" jsonb;
