-- CreateEnum
CREATE TYPE "WearableProvider" AS ENUM ('HEALTH_CONNECT', 'NOISEFIT_EXPORT', 'GENERIC_JSON', 'GENERIC_CSV');

-- CreateTable
CREATE TABLE "daily_activity_summaries" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "log_date" DATE NOT NULL,
    "steps" INTEGER,
    "distance_meters" DOUBLE PRECISION,
    "active_calories_kcal" DOUBLE PRECISION,
    "resting_heart_rate_bpm" INTEGER,
    "avg_heart_rate_bpm" INTEGER,
    "spo2_pct" DOUBLE PRECISION,
    "source" "RecordSource" NOT NULL DEFAULT 'WEARABLE',
    "external_id" TEXT,
    "device_name" TEXT,
    "notes" TEXT,
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "daily_activity_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wearable_import_batches" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "provider" "WearableProvider" NOT NULL,
    "imported_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "records_received" INTEGER NOT NULL,
    "records_created" INTEGER NOT NULL,
    "records_skipped_duplicate" INTEGER NOT NULL,
    "records_skipped_manual_conflict" INTEGER NOT NULL,
    "summary_json" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wearable_import_batches_pkey" PRIMARY KEY ("id")
);

-- Indexes & Partial Unique Dedupe Indexes
CREATE INDEX "daily_activity_summaries_user_id_log_date_idx" ON "daily_activity_summaries"("user_id", "log_date");
CREATE INDEX "wearable_import_batches_user_id_imported_at_idx" ON "wearable_import_batches"("user_id", "imported_at");

CREATE UNIQUE INDEX IF NOT EXISTS "daily_activity_wearable_dedupe_idx"
  ON "daily_activity_summaries"("user_id", "source", "external_id")
  WHERE "external_id" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "weight_entries_wearable_dedupe_idx"
  ON "weight_entries"("user_id", "source", "external_id")
  WHERE "external_id" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "sleep_entries_wearable_dedupe_idx"
  ON "sleep_entries"("user_id", "source", "external_id")
  WHERE "external_id" IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "workout_sessions_wearable_dedupe_idx"
  ON "workout_sessions"("user_id", "source", "external_id")
  WHERE "external_id" IS NOT NULL;

-- Foreign Keys
ALTER TABLE "daily_activity_summaries" ADD CONSTRAINT "daily_activity_summaries_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "wearable_import_batches" ADD CONSTRAINT "wearable_import_batches_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RLS
ALTER TABLE "daily_activity_summaries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "daily_activity_summaries" FORCE ROW LEVEL SECURITY;

CREATE POLICY "daily_activity_summaries_user_isolation" ON "daily_activity_summaries"
  USING ("user_id" = current_setting('app.current_user_id', true)::uuid)
  WITH CHECK ("user_id" = current_setting('app.current_user_id', true)::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "daily_activity_summaries" TO "app_user";

ALTER TABLE "wearable_import_batches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "wearable_import_batches" FORCE ROW LEVEL SECURITY;

CREATE POLICY "wearable_import_batches_user_isolation" ON "wearable_import_batches"
  USING ("user_id" = current_setting('app.current_user_id', true)::uuid)
  WITH CHECK ("user_id" = current_setting('app.current_user_id', true)::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "wearable_import_batches" TO "app_user";
