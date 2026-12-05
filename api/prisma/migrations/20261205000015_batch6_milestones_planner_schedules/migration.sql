-- Batch 6: Gentle Milestones (P10), Per-Weekday Schedules (P11), and Weekly Meal Planner (P07).
-- Additive migration with strict ENABLE + FORCE ROW LEVEL SECURITY and app_user grants.

CREATE TYPE "MilestoneKind" AS ENUM ('WEIGHT', 'STRENGTH');
CREATE TYPE "MealPlanStatus" AS ENUM ('PLANNED', 'LOGGED', 'SKIPPED');

-- 1. milestones
CREATE TABLE "milestones" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "kind" "MilestoneKind" NOT NULL,
  "title" TEXT NOT NULL,
  "exercise_id" UUID,
  "target_value" DOUBLE PRECISION NOT NULL,
  "unit" TEXT NOT NULL,
  "start_value" DOUBLE PRECISION,
  "achieved_at" TIMESTAMPTZ(6),
  "notes" TEXT,
  "deleted_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "milestones_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "milestones_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "milestones_exercise_id_fkey"
    FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "milestones_user_id_kind_deleted_at_idx"
  ON "milestones"("user_id", "kind", "deleted_at");

ALTER TABLE "milestones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "milestones" FORCE ROW LEVEL SECURITY;

CREATE POLICY "milestones_isolation" ON "milestones"
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "milestones" TO "app_user";

-- 2. weekday_schedules
CREATE TABLE "weekday_schedules" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "day_of_week" INTEGER NOT NULL,
  "wake_time" TEXT,
  "sleep_time" TEXT,
  "quiet_start" TEXT,
  "quiet_end" TEXT,
  "is_workout_day" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "weekday_schedules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "weekday_schedules_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "weekday_schedules_user_id_day_of_week_key"
  ON "weekday_schedules"("user_id", "day_of_week");

CREATE INDEX "weekday_schedules_user_id_idx"
  ON "weekday_schedules"("user_id");

ALTER TABLE "weekday_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "weekday_schedules" FORCE ROW LEVEL SECURITY;

CREATE POLICY "weekday_schedules_isolation" ON "weekday_schedules"
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "weekday_schedules" TO "app_user";

-- 3. meal_plan_entries
CREATE TABLE "meal_plan_entries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "plan_date" DATE NOT NULL,
  "meal_type" "MealType" NOT NULL,
  "food_id" UUID,
  "recipe_id" UUID,
  "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
  "unit_label" TEXT NOT NULL DEFAULT '1 serving',
  "notes" TEXT,
  "status" "MealPlanStatus" NOT NULL DEFAULT 'PLANNED',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "meal_plan_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "meal_plan_entries_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "meal_plan_entries_food_id_fkey"
    FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "meal_plan_entries_recipe_id_fkey"
    FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "meal_plan_entries_user_id_plan_date_idx"
  ON "meal_plan_entries"("user_id", "plan_date");

ALTER TABLE "meal_plan_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_plan_entries" FORCE ROW LEVEL SECURITY;

CREATE POLICY "meal_plan_entries_isolation" ON "meal_plan_entries"
  USING ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK ("user_id" = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "meal_plan_entries" TO "app_user";
