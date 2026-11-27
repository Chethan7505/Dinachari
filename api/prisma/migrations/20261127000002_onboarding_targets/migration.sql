-- CreateEnum
CREATE TYPE "SexForEquations" AS ENUM ('MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "ActivityLevel" AS ENUM ('SEDENTARY', 'LIGHT', 'MODERATE', 'VERY', 'EXTREME');

-- CreateEnum
CREATE TYPE "GoalDirection" AS ENUM ('GAIN', 'MAINTAIN', 'LOSE');

-- CreateEnum
CREATE TYPE "GoalTag" AS ENUM (
    'BUILD_MUSCLE',
    'IMPROVE_ENERGY',
    'BETTER_DIGESTION',
    'CONSISTENT_ROUTINE',
    'WEIGHT_MANAGEMENT',
    'HYDRATION',
    'FITNESS_STRENGTH'
);

-- CreateEnum
CREATE TYPE "DietType" AS ENUM ('VEGETARIAN', 'EGGETARIAN', 'NON_VEGETARIAN', 'VEGAN', 'OTHER');

-- CreateEnum
CREATE TYPE "RecordSource" AS ENUM ('MANUAL', 'AI_CONFIRMED', 'WEARABLE', 'SYSTEM');

-- CreateEnum
CREATE TYPE "TargetOrigin" AS ENUM ('CALCULATED', 'STANDARD_REFERENCE', 'USER_SET', 'AI_SUGGESTED');

-- CreateEnum
CREATE TYPE "TargetKey" AS ENUM (
    'KCAL',
    'PROTEIN_G',
    'FIBRE_G',
    'WATER_ML',
    'FRUIT_SERVINGS',
    'VEG_G',
    'DAIRY_ML',
    'WEIGHT_KG'
);

-- AlterTable
ALTER TABLE "user_profiles"
    ADD COLUMN "gender_identity" TEXT,
    ADD COLUMN "sex_for_equations" "SexForEquations",
    ADD COLUMN "height_cm" DOUBLE PRECISION,
    ADD COLUMN "activity_level" "ActivityLevel",
    ADD COLUMN "goal_direction" "GoalDirection",
    ADD COLUMN "goals" "GoalTag"[] NOT NULL DEFAULT ARRAY[]::"GoalTag"[],
    ADD COLUMN "diet_type" "DietType",
    ADD COLUMN "allergies" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "foods_avoided" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "monthly_food_budget_inr" INTEGER,
    ADD COLUMN "lives_in_hostel_or_pg" BOOLEAN,
    ADD COLUMN "has_fridge" BOOLEAN,
    ADD COLUMN "has_kettle_or_cooking" BOOLEAN,
    ADD COLUMN "specialised_needs_flag" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "body_metrics" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "weight_kg" DOUBLE PRECISION NOT NULL,
    "height_cm" DOUBLE PRECISION,
    "waist_cm" DOUBLE PRECISION,
    "source" "RecordSource" NOT NULL DEFAULT 'MANUAL',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "body_metrics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nutrition_targets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "key" "TargetKey" NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL,
    "effective_from" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "origin" "TargetOrigin" NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "nutrition_targets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "body_metrics_user_id_recorded_at_idx" ON "body_metrics"("user_id", "recorded_at");

-- CreateIndex
CREATE INDEX "nutrition_targets_user_id_key_effective_from_idx" ON "nutrition_targets"("user_id", "key", "effective_from");

-- AddForeignKey
ALTER TABLE "body_metrics" ADD CONSTRAINT "body_metrics_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nutrition_targets" ADD CONSTRAINT "nutrition_targets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security: body_metrics
ALTER TABLE "body_metrics" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "body_metrics" FORCE ROW LEVEL SECURITY;

CREATE POLICY "body_metrics_isolation" ON "body_metrics"
    USING ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''))
    WITH CHECK ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''));

-- Row Level Security: nutrition_targets
ALTER TABLE "nutrition_targets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "nutrition_targets" FORCE ROW LEVEL SECURITY;

CREATE POLICY "nutrition_targets_isolation" ON "nutrition_targets"
    USING ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''))
    WITH CHECK ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''));

-- Grants for restricted runtime role app_user
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "body_metrics", "nutrition_targets" TO "app_user";
