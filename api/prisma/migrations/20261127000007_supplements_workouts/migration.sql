-- Migration: 20261127000007_supplements_workouts
-- Adds Module A (Supplements) and Module B (Workouts & Exercise Library)
-- All user-owned tables have ENABLE + FORCE ROW LEVEL SECURITY and app_user grants.

CREATE TYPE "SupplementForm" AS ENUM (
  'TABLET', 'CAPSULE', 'POWDER', 'LIQUID', 'CHEWABLE', 'DROPS', 'OTHER'
);

CREATE TYPE "SupplementFrequency" AS ENUM (
  'DAILY', 'WEEKDAYS', 'MULTIPLE_DAILY', 'CUSTOM', 'AS_NEEDED'
);

CREATE TYPE "SupplementIntakeStatus" AS ENUM (
  'TAKEN', 'SKIPPED'
);

CREATE TYPE "WorkoutCategory" AS ENUM (
  'STRENGTH', 'CARDIO', 'WALKING', 'RUNNING', 'CYCLING', 'MOBILITY', 'SPORTS', 'OTHER'
);

CREATE TYPE "ExerciseMetricType" AS ENUM (
  'REPS', 'DURATION', 'DISTANCE'
);

CREATE TYPE "WorkoutStatus" AS ENUM (
  'COMPLETED', 'INCOMPLETE', 'CANCELLED'
);

-- ============================================================
-- 1. supplements
-- ============================================================
CREATE TABLE "supplements" (
  "id"           UUID             NOT NULL DEFAULT gen_random_uuid(),
  "user_id"      UUID             NOT NULL,
  "name"         TEXT             NOT NULL,
  "brand"        TEXT,
  "form"         "SupplementForm" NOT NULL DEFAULT 'TABLET',
  "serving_size" TEXT             NOT NULL,
  "start_date"   DATE             NOT NULL,
  "end_date"     DATE,
  "is_active"    BOOLEAN          NOT NULL DEFAULT true,
  "notes"        TEXT,
  "deleted_at"   TIMESTAMPTZ,
  "created_at"   TIMESTAMPTZ      NOT NULL DEFAULT now(),
  "updated_at"   TIMESTAMPTZ      NOT NULL DEFAULT now(),
  CONSTRAINT "supplements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "supplements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "supplements_user_id_is_active_idx" ON "supplements"("user_id", "is_active");

ALTER TABLE "supplements" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "supplements" FORCE ROW LEVEL SECURITY;

CREATE POLICY "supplements_user_isolation" ON "supplements"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 2. supplement_ingredients
-- ============================================================
CREATE TABLE "supplement_ingredients" (
  "id"              UUID             NOT NULL DEFAULT gen_random_uuid(),
  "supplement_id"   UUID             NOT NULL,
  "name"            TEXT             NOT NULL,
  "amount"          DOUBLE PRECISION NOT NULL,
  "unit"            TEXT             NOT NULL,
  "daily_value_pct" DOUBLE PRECISION,
  "sort_order"      INTEGER          NOT NULL DEFAULT 0,
  CONSTRAINT "supplement_ingredients_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "supplement_ingredients_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "supplement_ingredients_supplement_id_fkey" FOREIGN KEY ("supplement_id") REFERENCES "supplements"("id") ON DELETE CASCADE
);

CREATE INDEX "supplement_ingredients_supplement_id_idx" ON "supplement_ingredients"("supplement_id");

ALTER TABLE "supplement_ingredients" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "supplement_ingredients" FORCE ROW LEVEL SECURITY;

CREATE POLICY "supplement_ingredients_user_isolation" ON "supplement_ingredients"
  USING (
    EXISTS (
      SELECT 1 FROM "supplements" s
      WHERE s.id = supplement_id AND s.user_id::text = current_setting('app.current_user_id', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "supplements" s
      WHERE s.id = supplement_id AND s.user_id::text = current_setting('app.current_user_id', true)
    )
  );

-- ============================================================
-- 3. supplement_schedules
-- ============================================================
CREATE TABLE "supplement_schedules" (
  "id"               UUID                  NOT NULL DEFAULT gen_random_uuid(),
  "user_id"          UUID                  NOT NULL,
  "supplement_id"    UUID                  NOT NULL,
  "dose_quantity"    DOUBLE PRECISION      NOT NULL,
  "dose_unit"        TEXT                  NOT NULL,
  "frequency"        "SupplementFrequency" NOT NULL DEFAULT 'DAILY',
  "weekdays"         INTEGER[]             NOT NULL DEFAULT '{}',
  "scheduled_time"   TEXT                  NOT NULL,
  "start_date"       DATE                  NOT NULL,
  "end_date"         DATE,
  "timezone"         TEXT                  NOT NULL DEFAULT 'Asia/Kolkata',
  "reminder_enabled" BOOLEAN               NOT NULL DEFAULT true,
  "is_paused"        BOOLEAN               NOT NULL DEFAULT false,
  "notes"            TEXT,
  "deleted_at"       TIMESTAMPTZ,
  "created_at"       TIMESTAMPTZ           NOT NULL DEFAULT now(),
  "updated_at"       TIMESTAMPTZ           NOT NULL DEFAULT now(),
  CONSTRAINT "supplement_schedules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "supplement_schedules_dose_check" CHECK ("dose_quantity" > 0),
  CONSTRAINT "supplement_schedules_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
  CONSTRAINT "supplement_schedules_supplement_id_fkey" FOREIGN KEY ("supplement_id") REFERENCES "supplements"("id") ON DELETE CASCADE
);

CREATE INDEX "supplement_schedules_user_id_supplement_id_idx" ON "supplement_schedules"("user_id", "supplement_id");

ALTER TABLE "supplement_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "supplement_schedules" FORCE ROW LEVEL SECURITY;

CREATE POLICY "supplement_schedules_user_isolation" ON "supplement_schedules"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 4. supplement_intakes
-- ============================================================
CREATE TABLE "supplement_intakes" (
  "id"                UUID                     NOT NULL DEFAULT gen_random_uuid(),
  "user_id"           UUID                     NOT NULL,
  "supplement_id"     UUID                     NOT NULL,
  "schedule_id"       UUID,
  "quantity"          DOUBLE PRECISION         NOT NULL,
  "unit"              TEXT                     NOT NULL,
  "log_date"          DATE                     NOT NULL,
  "taken_at"          TIMESTAMPTZ              NOT NULL,
  "status"            "SupplementIntakeStatus" NOT NULL DEFAULT 'TAKEN',
  "reason"            TEXT,
  "notes"             TEXT,
  "source"            "RecordSource"           NOT NULL DEFAULT 'MANUAL',
  "client_request_id" TEXT                     NOT NULL,
  "deleted_at"        TIMESTAMPTZ,
  "created_at"        TIMESTAMPTZ              NOT NULL DEFAULT now(),
  "updated_at"        TIMESTAMPTZ              NOT NULL DEFAULT now(),
  CONSTRAINT "supplement_intakes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "supplement_intakes_user_id_client_request_id_key" UNIQUE ("user_id", "client_request_id"),
  CONSTRAINT "supplement_intakes_quantity_check" CHECK ("quantity" > 0),
  CONSTRAINT "supplement_intakes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
  CONSTRAINT "supplement_intakes_supplement_id_fkey" FOREIGN KEY ("supplement_id") REFERENCES "supplements"("id") ON DELETE CASCADE,
  CONSTRAINT "supplement_intakes_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "supplement_schedules"("id") ON DELETE SET NULL
);

CREATE INDEX "supplement_intakes_user_id_log_date_idx" ON "supplement_intakes"("user_id", "log_date");
CREATE INDEX "supplement_intakes_user_id_supp_date_idx" ON "supplement_intakes"("user_id", "supplement_id", "log_date");

ALTER TABLE "supplement_intakes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "supplement_intakes" FORCE ROW LEVEL SECURITY;

CREATE POLICY "supplement_intakes_user_isolation" ON "supplement_intakes"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 5. exercises (shared owner_user_id IS NULL + user custom)
-- ============================================================
CREATE TABLE "exercises" (
  "id"            UUID                 NOT NULL DEFAULT gen_random_uuid(),
  "owner_user_id" UUID,
  "name"          TEXT                 NOT NULL,
  "category"      "WorkoutCategory"    NOT NULL,
  "muscle_group"  TEXT,
  "equipment"     TEXT,
  "description"   TEXT,
  "instructions"  TEXT,
  "metric_type"   "ExerciseMetricType" NOT NULL,
  "is_custom"     BOOLEAN              NOT NULL DEFAULT false,
  "is_active"     BOOLEAN              NOT NULL DEFAULT true,
  "created_at"    TIMESTAMPTZ          NOT NULL DEFAULT now(),
  "updated_at"    TIMESTAMPTZ          NOT NULL DEFAULT now(),
  CONSTRAINT "exercises_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "exercises_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "exercises_owner_user_id_is_active_idx" ON "exercises"("owner_user_id", "is_active");
CREATE INDEX "exercises_category_is_active_idx" ON "exercises"("category", "is_active");

ALTER TABLE "exercises" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "exercises" FORCE ROW LEVEL SECURITY;

CREATE POLICY "exercises_select_shared_or_own" ON "exercises"
  FOR SELECT
  USING (owner_user_id IS NULL OR owner_user_id::text = current_setting('app.current_user_id', true));

CREATE POLICY "exercises_insert_own" ON "exercises"
  FOR INSERT
  WITH CHECK (owner_user_id::text = current_setting('app.current_user_id', true));

CREATE POLICY "exercises_update_own" ON "exercises"
  FOR UPDATE
  USING (owner_user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (owner_user_id::text = current_setting('app.current_user_id', true));

CREATE POLICY "exercises_delete_own" ON "exercises"
  FOR DELETE
  USING (owner_user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 6. workout_sessions
-- ============================================================
CREATE TABLE "workout_sessions" (
  "id"                UUID              NOT NULL DEFAULT gen_random_uuid(),
  "user_id"           UUID              NOT NULL,
  "title"             TEXT,
  "category"          "WorkoutCategory" NOT NULL,
  "custom_category"   TEXT,
  "log_date"          DATE              NOT NULL,
  "started_at"        TIMESTAMPTZ       NOT NULL,
  "ended_at"          TIMESTAMPTZ,
  "duration_minutes"  INTEGER,
  "perceived_effort"  INTEGER,
  "status"            "WorkoutStatus"   NOT NULL DEFAULT 'COMPLETED',
  "notes"             TEXT,
  "source"            "RecordSource"    NOT NULL DEFAULT 'MANUAL',
  "external_id"       TEXT,
  "client_request_id" TEXT              NOT NULL,
  "deleted_at"        TIMESTAMPTZ,
  "created_at"        TIMESTAMPTZ       NOT NULL DEFAULT now(),
  "updated_at"        TIMESTAMPTZ       NOT NULL DEFAULT now(),
  CONSTRAINT "workout_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workout_sessions_user_id_client_request_id_key" UNIQUE ("user_id", "client_request_id"),
  CONSTRAINT "workout_sessions_effort_check" CHECK ("perceived_effort" IS NULL OR ("perceived_effort" >= 1 AND "perceived_effort" <= 10)),
  CONSTRAINT "workout_sessions_duration_check" CHECK ("duration_minutes" IS NULL OR ("duration_minutes" >= 1 AND "duration_minutes" <= 1440)),
  CONSTRAINT "workout_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "workout_sessions_user_id_log_date_idx" ON "workout_sessions"("user_id", "log_date");
CREATE INDEX "workout_sessions_user_id_cat_date_idx" ON "workout_sessions"("user_id", "category", "log_date");
CREATE UNIQUE INDEX "workout_sessions_user_source_external_idx"
  ON "workout_sessions"("user_id", "source", "external_id")
  WHERE "external_id" IS NOT NULL;

ALTER TABLE "workout_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workout_sessions" FORCE ROW LEVEL SECURITY;

CREATE POLICY "workout_sessions_user_isolation" ON "workout_sessions"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 7. workout_exercises & workout_sets
-- ============================================================
CREATE TABLE "workout_exercises" (
  "id"          UUID    NOT NULL DEFAULT gen_random_uuid(),
  "session_id"  UUID    NOT NULL,
  "exercise_id" UUID    NOT NULL,
  "sort_order"  INTEGER NOT NULL DEFAULT 0,
  "notes"       TEXT,
  CONSTRAINT "workout_exercises_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workout_exercises_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "workout_sessions"("id") ON DELETE CASCADE,
  CONSTRAINT "workout_exercises_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE RESTRICT
);

CREATE INDEX "workout_exercises_session_id_idx" ON "workout_exercises"("session_id");
CREATE INDEX "workout_exercises_exercise_id_idx" ON "workout_exercises"("exercise_id");

ALTER TABLE "workout_exercises" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workout_exercises" FORCE ROW LEVEL SECURITY;

CREATE POLICY "workout_exercises_user_isolation" ON "workout_exercises"
  USING (
    EXISTS (
      SELECT 1 FROM "workout_sessions" ws
      WHERE ws.id = session_id AND ws.user_id::text = current_setting('app.current_user_id', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "workout_sessions" ws
      WHERE ws.id = session_id AND ws.user_id::text = current_setting('app.current_user_id', true)
    )
  );

CREATE TABLE "workout_sets" (
  "id"                  UUID             NOT NULL DEFAULT gen_random_uuid(),
  "workout_exercise_id" UUID             NOT NULL,
  "set_number"          INTEGER          NOT NULL,
  "reps"                INTEGER,
  "weight_kg"           DOUBLE PRECISION,
  "duration_seconds"    INTEGER,
  "distance_meters"     DOUBLE PRECISION,
  "is_warmup"           BOOLEAN          NOT NULL DEFAULT false,
  "notes"               TEXT,
  CONSTRAINT "workout_sets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workout_sets_workout_exercise_id_fkey" FOREIGN KEY ("workout_exercise_id") REFERENCES "workout_exercises"("id") ON DELETE CASCADE
);

CREATE INDEX "workout_sets_workout_exercise_id_idx" ON "workout_sets"("workout_exercise_id");

ALTER TABLE "workout_sets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workout_sets" FORCE ROW LEVEL SECURITY;

CREATE POLICY "workout_sets_user_isolation" ON "workout_sets"
  USING (
    EXISTS (
      SELECT 1 FROM "workout_exercises" we
      JOIN "workout_sessions" ws ON ws.id = we.session_id
      WHERE we.id = workout_exercise_id AND ws.user_id::text = current_setting('app.current_user_id', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "workout_exercises" we
      JOIN "workout_sessions" ws ON ws.id = we.session_id
      WHERE we.id = workout_exercise_id AND ws.user_id::text = current_setting('app.current_user_id', true)
    )
  );

-- ============================================================
-- 8. workout_templates & workout_template_exercises
-- ============================================================
CREATE TABLE "workout_templates" (
  "id"         UUID              NOT NULL DEFAULT gen_random_uuid(),
  "user_id"    UUID              NOT NULL,
  "name"       TEXT              NOT NULL,
  "category"   "WorkoutCategory" NOT NULL DEFAULT 'STRENGTH',
  "notes"      TEXT,
  "created_at" TIMESTAMPTZ       NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ       NOT NULL DEFAULT now(),
  CONSTRAINT "workout_templates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workout_templates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "workout_templates_user_id_idx" ON "workout_templates"("user_id");

ALTER TABLE "workout_templates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workout_templates" FORCE ROW LEVEL SECURITY;

CREATE POLICY "workout_templates_user_isolation" ON "workout_templates"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

CREATE TABLE "workout_template_exercises" (
  "id"                       UUID             NOT NULL DEFAULT gen_random_uuid(),
  "template_id"              UUID             NOT NULL,
  "exercise_id"              UUID             NOT NULL,
  "sort_order"               INTEGER          NOT NULL DEFAULT 0,
  "default_sets"             INTEGER          NOT NULL DEFAULT 3,
  "default_reps"             INTEGER,
  "default_weight_kg"        DOUBLE PRECISION,
  "default_duration_seconds" INTEGER,
  "default_distance_meters"  DOUBLE PRECISION,
  "notes"                    TEXT,
  CONSTRAINT "workout_template_exercises_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "workout_template_exercises_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "workout_templates"("id") ON DELETE CASCADE,
  CONSTRAINT "workout_template_exercises_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "exercises"("id") ON DELETE RESTRICT
);

CREATE INDEX "workout_template_exercises_template_id_idx" ON "workout_template_exercises"("template_id");

ALTER TABLE "workout_template_exercises" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "workout_template_exercises" FORCE ROW LEVEL SECURITY;

CREATE POLICY "workout_template_exercises_user_isolation" ON "workout_template_exercises"
  USING (
    EXISTS (
      SELECT 1 FROM "workout_templates" wt
      WHERE wt.id = template_id AND wt.user_id::text = current_setting('app.current_user_id', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "workout_templates" wt
      WHERE wt.id = template_id AND wt.user_id::text = current_setting('app.current_user_id', true)
    )
  );

-- ============================================================
-- 9. Grants for app_user
-- ============================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON "supplements"                TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "supplement_ingredients"     TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "supplement_schedules"       TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "supplement_intakes"         TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "exercises"                  TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "workout_sessions"           TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "workout_exercises"          TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "workout_sets"               TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "workout_templates"          TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "workout_template_exercises" TO app_user;
