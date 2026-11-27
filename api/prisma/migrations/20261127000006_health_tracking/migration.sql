-- Migration: 20261127000006_health_tracking
-- Adds WeightEntry, BodyMeasurement, SleepEntry, OutdoorEntry, DailyCheckin
-- Extends RecordSource with IMPORT, TargetKey with SLEEP_DURATION_MIN, HabitLog with source_record_id

ALTER TYPE "RecordSource" ADD VALUE IF NOT EXISTS 'IMPORT';
ALTER TYPE "TargetKey" ADD VALUE IF NOT EXISTS 'SLEEP_DURATION_MIN';

CREATE TYPE "TimeOfDay" AS ENUM (
  'MORNING',
  'MIDDAY',
  'AFTERNOON',
  'EVENING',
  'UNKNOWN'
);

ALTER TABLE "habit_logs"
  ADD COLUMN IF NOT EXISTS "source_record_id" UUID;

CREATE INDEX IF NOT EXISTS "habit_logs_source_record_id_idx" ON "habit_logs"("source_record_id");

-- ============================================================
-- 1. weight_entries
-- ============================================================
CREATE TABLE "weight_entries" (
  "id"                UUID             NOT NULL DEFAULT gen_random_uuid(),
  "user_id"           UUID             NOT NULL,
  "measured_at"       TIMESTAMPTZ      NOT NULL,
  "log_date"          DATE             NOT NULL,
  "weight_kg"         DOUBLE PRECISION NOT NULL,
  "notes"             TEXT,
  "source"            "RecordSource"   NOT NULL DEFAULT 'MANUAL',
  "external_id"       TEXT,
  "client_request_id" TEXT             NOT NULL,
  "deleted_at"        TIMESTAMPTZ,
  "created_at"        TIMESTAMPTZ      NOT NULL DEFAULT now(),
  "updated_at"        TIMESTAMPTZ      NOT NULL DEFAULT now(),
  CONSTRAINT "weight_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "weight_entries_user_id_client_request_id_key" UNIQUE ("user_id", "client_request_id"),
  CONSTRAINT "weight_entries_weight_check" CHECK ("weight_kg" >= 20 AND "weight_kg" <= 300),
  CONSTRAINT "weight_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "weight_entries_user_id_log_date_idx" ON "weight_entries"("user_id", "log_date");
CREATE UNIQUE INDEX "weight_entries_user_source_external_idx"
  ON "weight_entries"("user_id", "source", "external_id")
  WHERE "external_id" IS NOT NULL;

ALTER TABLE "weight_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "weight_entries" FORCE ROW LEVEL SECURITY;

CREATE POLICY "weight_entries_user_isolation" ON "weight_entries"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 2. body_measurements
-- ============================================================
CREATE TABLE "body_measurements" (
  "id"                UUID             NOT NULL DEFAULT gen_random_uuid(),
  "user_id"           UUID             NOT NULL,
  "measured_at"       TIMESTAMPTZ      NOT NULL,
  "log_date"          DATE             NOT NULL,
  "waist_cm"          DOUBLE PRECISION,
  "chest_cm"          DOUBLE PRECISION,
  "arm_cm"            DOUBLE PRECISION,
  "thigh_cm"          DOUBLE PRECISION,
  "source"            "RecordSource"   NOT NULL DEFAULT 'MANUAL',
  "notes"             TEXT,
  "client_request_id" TEXT             NOT NULL,
  "deleted_at"        TIMESTAMPTZ,
  "created_at"        TIMESTAMPTZ      NOT NULL DEFAULT now(),
  "updated_at"        TIMESTAMPTZ      NOT NULL DEFAULT now(),
  CONSTRAINT "body_measurements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "body_measurements_user_id_client_request_id_key" UNIQUE ("user_id", "client_request_id"),
  CONSTRAINT "body_measurements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "body_measurements_user_id_log_date_idx" ON "body_measurements"("user_id", "log_date");

ALTER TABLE "body_measurements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "body_measurements" FORCE ROW LEVEL SECURITY;

CREATE POLICY "body_measurements_user_isolation" ON "body_measurements"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 3. sleep_entries
-- ============================================================
CREATE TABLE "sleep_entries" (
  "id"                UUID           NOT NULL DEFAULT gen_random_uuid(),
  "user_id"           UUID           NOT NULL,
  "sleep_start"       TIMESTAMPTZ    NOT NULL,
  "wake_at"           TIMESTAMPTZ    NOT NULL,
  "log_date"          DATE           NOT NULL,
  "duration_minutes"  INTEGER        NOT NULL,
  "self_quality"      INTEGER,
  "device_score"      INTEGER,
  "stages_json"       JSONB,
  "source"            "RecordSource" NOT NULL DEFAULT 'MANUAL',
  "external_id"       TEXT,
  "notes"             TEXT,
  "client_request_id" TEXT           NOT NULL,
  "deleted_at"        TIMESTAMPTZ,
  "created_at"        TIMESTAMPTZ    NOT NULL DEFAULT now(),
  "updated_at"        TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT "sleep_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sleep_entries_user_id_client_request_id_key" UNIQUE ("user_id", "client_request_id"),
  CONSTRAINT "sleep_entries_duration_check" CHECK ("duration_minutes" > 0 AND "duration_minutes" < 1440),
  CONSTRAINT "sleep_entries_quality_check" CHECK ("self_quality" IS NULL OR ("self_quality" >= 1 AND "self_quality" <= 5)),
  CONSTRAINT "sleep_entries_device_check" CHECK ("device_score" IS NULL OR ("device_score" >= 0 AND "device_score" <= 100)),
  CONSTRAINT "sleep_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "sleep_entries_user_id_log_date_idx" ON "sleep_entries"("user_id", "log_date");
CREATE UNIQUE INDEX "sleep_entries_user_source_external_idx"
  ON "sleep_entries"("user_id", "source", "external_id")
  WHERE "external_id" IS NOT NULL;

ALTER TABLE "sleep_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "sleep_entries" FORCE ROW LEVEL SECURITY;

CREATE POLICY "sleep_entries_user_isolation" ON "sleep_entries"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 4. outdoor_entries
-- ============================================================
CREATE TABLE "outdoor_entries" (
  "id"                UUID           NOT NULL DEFAULT gen_random_uuid(),
  "user_id"           UUID           NOT NULL,
  "log_date"          DATE           NOT NULL,
  "minutes"           INTEGER        NOT NULL,
  "time_of_day"       "TimeOfDay"    NOT NULL DEFAULT 'UNKNOWN',
  "notes"             TEXT,
  "source"            "RecordSource" NOT NULL DEFAULT 'MANUAL',
  "client_request_id" TEXT           NOT NULL,
  "deleted_at"        TIMESTAMPTZ,
  "created_at"        TIMESTAMPTZ    NOT NULL DEFAULT now(),
  "updated_at"        TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT "outdoor_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "outdoor_entries_user_id_client_request_id_key" UNIQUE ("user_id", "client_request_id"),
  CONSTRAINT "outdoor_entries_minutes_check" CHECK ("minutes" >= 1 AND "minutes" <= 720),
  CONSTRAINT "outdoor_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "outdoor_entries_user_id_log_date_idx" ON "outdoor_entries"("user_id", "log_date");

ALTER TABLE "outdoor_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "outdoor_entries" FORCE ROW LEVEL SECURITY;

CREATE POLICY "outdoor_entries_user_isolation" ON "outdoor_entries"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 5. daily_checkins
-- ============================================================
CREATE TABLE "daily_checkins" (
  "id"         UUID        NOT NULL DEFAULT gen_random_uuid(),
  "user_id"    UUID        NOT NULL,
  "log_date"   DATE        NOT NULL,
  "energy"     INTEGER     NOT NULL,
  "appetite"   INTEGER     NOT NULL,
  "wellness"   INTEGER     NOT NULL,
  "notes"      TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "daily_checkins_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "daily_checkins_user_id_log_date_key" UNIQUE ("user_id", "log_date"),
  CONSTRAINT "daily_checkins_energy_check" CHECK ("energy" >= 1 AND "energy" <= 5),
  CONSTRAINT "daily_checkins_appetite_check" CHECK ("appetite" >= 1 AND "appetite" <= 5),
  CONSTRAINT "daily_checkins_wellness_check" CHECK ("wellness" >= 1 AND "wellness" <= 5),
  CONSTRAINT "daily_checkins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "daily_checkins_user_id_log_date_idx" ON "daily_checkins"("user_id", "log_date");

ALTER TABLE "daily_checkins" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "daily_checkins" FORCE ROW LEVEL SECURITY;

CREATE POLICY "daily_checkins_user_isolation" ON "daily_checkins"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 6. Grants for app_user
-- ============================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON "weight_entries"    TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "body_measurements" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "sleep_entries"     TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "outdoor_entries"   TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "daily_checkins"    TO app_user;
