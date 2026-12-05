-- Batch 4: Flexible Life Modes, Custom Habits, Habit Skip Contexts,
-- Gentle Weekly Reflections, Custom Water Presets, and Supplement Refill Tracking.
-- Additive migration with strict ENABLE + FORCE ROW LEVEL SECURITY and app_user grants.

CREATE TYPE "LifeModeType" AS ENUM ('SICK_REST', 'EXAM_WEEK', 'TRAVEL', 'FESTIVAL_HOME');

-- Additive columns on existing tables
ALTER TABLE "user_profiles"
  ADD COLUMN IF NOT EXISTS "water_presets_ml" INTEGER[] NOT NULL DEFAULT ARRAY[250, 500, 750]::INTEGER[];

ALTER TABLE "habit_definitions"
  ADD COLUMN IF NOT EXISTS "is_custom" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "archived_at" TIMESTAMPTZ(6);

ALTER TABLE "supplements"
  ADD COLUMN IF NOT EXISTS "servings_remaining" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "low_stock_threshold" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "linked_grocery_name" TEXT;

-- 1. life_mode_periods
CREATE TABLE "life_mode_periods" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "mode" "LifeModeType" NOT NULL,
  "start_date" DATE NOT NULL,
  "end_date" DATE,
  "pause_reminders" BOOLEAN NOT NULL DEFAULT false,
  "soften_targets" BOOLEAN NOT NULL DEFAULT true,
  "note" TEXT,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "life_mode_periods_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "life_mode_periods_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "life_mode_periods_user_id_start_date_end_date_idx"
  ON "life_mode_periods"("user_id", "start_date", "end_date");

ALTER TABLE "life_mode_periods" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "life_mode_periods" FORCE ROW LEVEL SECURITY;

CREATE POLICY "life_mode_periods_isolation" ON "life_mode_periods"
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "life_mode_periods" TO "app_user";

-- 2. habit_skip_contexts
CREATE TABLE "habit_skip_contexts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "habit_key" TEXT NOT NULL,
  "log_date" DATE NOT NULL,
  "reason_tag" TEXT NOT NULL,
  "note" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "habit_skip_contexts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "habit_skip_contexts_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "habit_skip_contexts_user_id_habit_key_log_date_key"
  ON "habit_skip_contexts"("user_id", "habit_key", "log_date");

CREATE INDEX "habit_skip_contexts_user_id_log_date_idx"
  ON "habit_skip_contexts"("user_id", "log_date");

ALTER TABLE "habit_skip_contexts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "habit_skip_contexts" FORCE ROW LEVEL SECURITY;

CREATE POLICY "habit_skip_contexts_isolation" ON "habit_skip_contexts"
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "habit_skip_contexts" TO "app_user";

-- 3. weekly_reflections
CREATE TABLE "weekly_reflections" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "week_start_date" DATE NOT NULL,
  "highlight" TEXT,
  "blocker_note" TEXT,
  "next_week_focus" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "weekly_reflections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "weekly_reflections_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "weekly_reflections_user_id_week_start_date_key"
  ON "weekly_reflections"("user_id", "week_start_date");

CREATE INDEX "weekly_reflections_user_id_week_start_date_idx"
  ON "weekly_reflections"("user_id", "week_start_date");

ALTER TABLE "weekly_reflections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "weekly_reflections" FORCE ROW LEVEL SECURITY;

CREATE POLICY "weekly_reflections_isolation" ON "weekly_reflections"
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "weekly_reflections" TO "app_user";
