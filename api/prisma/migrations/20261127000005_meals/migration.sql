-- Migration: 20261127000005_meals
-- Adds meal tracker: Meal, MealItem, MealTemplate, MealTemplateItem
-- Extends HabitLog with optional meal_id link
-- Extends RecordSource enum with MEAL value

-- ============================================================
-- 1. Extend RecordSource enum
-- ============================================================
ALTER TYPE "RecordSource" ADD VALUE IF NOT EXISTS 'MEAL';

-- ============================================================
-- 2. Create MealType enum
-- ============================================================
CREATE TYPE "MealType" AS ENUM (
  'BREAKFAST',
  'LUNCH',
  'DINNER',
  'MORNING_SNACK',
  'EVENING_SNACK',
  'OTHER'
);

-- ============================================================
-- 3. Create MealSource enum
-- ============================================================
CREATE TYPE "MealSource" AS ENUM (
  'MANUAL',
  'TEMPLATE',
  'AI_CONFIRMED'
);

-- ============================================================
-- 4. meals table
-- ============================================================
CREATE TABLE "meals" (
  "id"               UUID        NOT NULL DEFAULT gen_random_uuid(),
  "user_id"          UUID        NOT NULL,
  "meal_type"        "MealType"  NOT NULL,
  "logged_at"        TIMESTAMPTZ NOT NULL,
  "log_date"         DATE        NOT NULL,
  "satisfaction"     INTEGER,
  "fullness"         INTEGER,
  "appetite"         INTEGER,
  "notes"            TEXT,
  "source"           "MealSource" NOT NULL DEFAULT 'MANUAL',
  "client_request_id" TEXT       NOT NULL,
  "deleted_at"       TIMESTAMPTZ,
  "created_at"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "meals_pkey"                     PRIMARY KEY ("id"),
  CONSTRAINT "meals_user_id_client_request_id_key" UNIQUE ("user_id", "client_request_id"),
  CONSTRAINT "meals_satisfaction_check"       CHECK ("satisfaction" IS NULL OR ("satisfaction" >= 1 AND "satisfaction" <= 5)),
  CONSTRAINT "meals_fullness_check"           CHECK ("fullness"     IS NULL OR ("fullness"     >= 1 AND "fullness"     <= 5)),
  CONSTRAINT "meals_appetite_check"           CHECK ("appetite"     IS NULL OR ("appetite"     >= 1 AND "appetite"     <= 5)),
  CONSTRAINT "meals_user_id_fkey"             FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "meals_user_id_log_date_idx" ON "meals"("user_id", "log_date");

ALTER TABLE "meals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meals" FORCE ROW LEVEL SECURITY;

CREATE POLICY "meals_user_isolation" ON "meals"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 5. meal_items table
-- ============================================================
CREATE TABLE "meal_items" (
  "id"             UUID        NOT NULL DEFAULT gen_random_uuid(),
  "meal_id"        UUID        NOT NULL,
  "food_id"        UUID        NOT NULL,
  "quantity"       DOUBLE PRECISION NOT NULL,
  "unit"           TEXT        NOT NULL,
  "amount_in_basis" DOUBLE PRECISION NOT NULL,
  "nutrients"      JSONB       NOT NULL DEFAULT '{}',
  "unknown_keys"   TEXT[]      NOT NULL DEFAULT '{}',
  "created_at"     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "meal_items_pkey"      PRIMARY KEY ("id"),
  CONSTRAINT "meal_items_meal_id_fkey" FOREIGN KEY ("meal_id") REFERENCES "meals"("id") ON DELETE CASCADE,
  CONSTRAINT "meal_items_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE RESTRICT
);

CREATE INDEX "meal_items_meal_id_idx" ON "meal_items"("meal_id");

ALTER TABLE "meal_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_items" FORCE ROW LEVEL SECURITY;

CREATE POLICY "meal_items_user_isolation" ON "meal_items"
  USING (
    EXISTS (
      SELECT 1 FROM "meals" m
      WHERE m.id = meal_id
        AND m.user_id::text = current_setting('app.current_user_id', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "meals" m
      WHERE m.id = meal_id
        AND m.user_id::text = current_setting('app.current_user_id', true)
    )
  );

-- ============================================================
-- 6. meal_templates table
-- ============================================================
CREATE TABLE "meal_templates" (
  "id"         UUID       NOT NULL DEFAULT gen_random_uuid(),
  "user_id"    UUID       NOT NULL,
  "name"       TEXT       NOT NULL,
  "meal_type"  "MealType" NOT NULL,
  "weekdays"   INTEGER[]  NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "meal_templates_pkey"         PRIMARY KEY ("id"),
  CONSTRAINT "meal_templates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "meal_templates_user_id_idx" ON "meal_templates"("user_id");

ALTER TABLE "meal_templates" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_templates" FORCE ROW LEVEL SECURITY;

CREATE POLICY "meal_templates_user_isolation" ON "meal_templates"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 7. meal_template_items table
-- ============================================================
CREATE TABLE "meal_template_items" (
  "id"          UUID NOT NULL DEFAULT gen_random_uuid(),
  "template_id" UUID NOT NULL,
  "food_id"     UUID NOT NULL,
  "quantity"    DOUBLE PRECISION NOT NULL,
  "unit"        TEXT NOT NULL,
  CONSTRAINT "meal_template_items_pkey"            PRIMARY KEY ("id"),
  CONSTRAINT "meal_template_items_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "meal_templates"("id") ON DELETE CASCADE,
  CONSTRAINT "meal_template_items_food_id_fkey"    FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE RESTRICT
);

CREATE INDEX "meal_template_items_template_id_idx" ON "meal_template_items"("template_id");

ALTER TABLE "meal_template_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "meal_template_items" FORCE ROW LEVEL SECURITY;

CREATE POLICY "meal_template_items_user_isolation" ON "meal_template_items"
  USING (
    EXISTS (
      SELECT 1 FROM "meal_templates" t
      WHERE t.id = template_id
        AND t.user_id::text = current_setting('app.current_user_id', true)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM "meal_templates" t
      WHERE t.id = template_id
        AND t.user_id::text = current_setting('app.current_user_id', true)
    )
  );

-- ============================================================
-- 8. Extend habit_logs with optional meal_id
-- ============================================================
ALTER TABLE "habit_logs"
  ADD COLUMN IF NOT EXISTS "meal_id" UUID REFERENCES "meals"("id") ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS "habit_logs_meal_id_idx" ON "habit_logs"("meal_id");

-- ============================================================
-- 9. Grants for app_user
-- ============================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON "meals"               TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "meal_items"          TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "meal_templates"      TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "meal_template_items" TO app_user;
