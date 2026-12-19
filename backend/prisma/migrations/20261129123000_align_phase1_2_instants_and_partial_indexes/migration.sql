-- Phase 1/2 timestamp and partial-index alignment.
-- Forward-only and additive: no table, column, index, constraint or row is
-- dropped, reset, truncated or deleted. Existing migration history is untouched.
-- Legacy TIMESTAMP(3) values are interpreted as UTC instants, matching the
-- verified session time zone and ClockService/ISO-8601 application behavior.

SET TIME ZONE 'UTC';

ALTER TABLE "users"
  ALTER COLUMN "last_login_at" TYPE timestamptz USING "last_login_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" TYPE timestamptz USING "created_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "updated_at" TYPE timestamptz USING "updated_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "deleted_at" TYPE timestamptz USING "deleted_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" SET DEFAULT now();

ALTER TABLE "refresh_tokens"
  ALTER COLUMN "expires_at" TYPE timestamptz USING "expires_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" TYPE timestamptz USING "created_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" SET DEFAULT now();

ALTER TABLE "password_reset_tokens"
  ALTER COLUMN "expires_at" TYPE timestamptz USING "expires_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" TYPE timestamptz USING "created_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" SET DEFAULT now();

ALTER TABLE "roles"
  ALTER COLUMN "created_at" TYPE timestamptz USING "created_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "updated_at" TYPE timestamptz USING "updated_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" SET DEFAULT now();

ALTER TABLE "permissions"
  ALTER COLUMN "created_at" TYPE timestamptz USING "created_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "updated_at" TYPE timestamptz USING "updated_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" SET DEFAULT now();

ALTER TABLE "user_roles"
  ALTER COLUMN "assigned_at" TYPE timestamptz USING "assigned_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "assigned_at" SET DEFAULT now();

ALTER TABLE "projects"
  ALTER COLUMN "created_at" TYPE timestamptz USING "created_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "updated_at" TYPE timestamptz USING "updated_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "deleted_at" TYPE timestamptz USING "deleted_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" SET DEFAULT now();

ALTER TABLE "project_members"
  ALTER COLUMN "joined_at" TYPE timestamptz USING "joined_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "joined_at" SET DEFAULT now();

-- "tasks"."due_date" is intentionally left as DATE: it is a calendar date.
ALTER TABLE "tasks"
  ALTER COLUMN "completed_at" TYPE timestamptz USING "completed_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" TYPE timestamptz USING "created_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "updated_at" TYPE timestamptz USING "updated_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "deleted_at" TYPE timestamptz USING "deleted_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" SET DEFAULT now();

ALTER TABLE "task_comments"
  ALTER COLUMN "created_at" TYPE timestamptz USING "created_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "updated_at" TYPE timestamptz USING "updated_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "deleted_at" TYPE timestamptz USING "deleted_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" SET DEFAULT now();

ALTER TABLE "task_attachments"
  ALTER COLUMN "created_at" TYPE timestamptz USING "created_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "deleted_at" TYPE timestamptz USING "deleted_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" SET DEFAULT now();

-- Phase 3 tables already use timestamptz and are deliberately unchanged.

-- SQL-only partial indexes required by SRS 4.2 and 4.7. The existing plain
-- indexes are retained so Prisma migrations remain non-destructive.
CREATE INDEX IF NOT EXISTS "users_deleted_at_is_null_idx"
  ON "users" ("deleted_at") WHERE "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "users_is_active_deleted_at_is_null_idx"
  ON "users" ("is_active", "deleted_at") WHERE "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "projects_deleted_at_is_null_idx"
  ON "projects" ("deleted_at") WHERE "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "tasks_deleted_at_is_null_idx"
  ON "tasks" ("deleted_at") WHERE "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "task_comments_deleted_at_is_null_idx"
  ON "task_comments" ("deleted_at") WHERE "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "task_attachments_deleted_at_is_null_idx"
  ON "task_attachments" ("deleted_at") WHERE "deleted_at" IS NULL;
