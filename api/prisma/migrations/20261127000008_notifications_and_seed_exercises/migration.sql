-- Migration: 20261127000008_notifications_and_seed_exercises
-- 1. Seeds the 9 default shared exercises idempotently (fixes unseeded DBs)
-- 2. Adds NotificationPreference, PushSubscription, ReminderSchedule, NotificationDelivery, DailyReview
-- All user-owned tables have ENABLE + FORCE ROW LEVEL SECURITY and app_user grants.

-- ============================================================
-- 1. Idempotent seed for shared default exercises
-- ============================================================
INSERT INTO "exercises" ("owner_user_id", "name", "category", "muscle_group", "equipment", "description", "metric_type", "is_custom", "is_active")
SELECT NULL, v.name, v.category::"WorkoutCategory", v.muscle_group, v.equipment, v.description, v.metric_type::"ExerciseMetricType", false, true
FROM (VALUES
  ('Push-ups',       'STRENGTH', 'Chest & Triceps', 'Bodyweight', 'Classic upper-body push exercise.',       'REPS'),
  ('Squats',         'STRENGTH', 'Legs & Glutes',   'Bodyweight', 'Lower-body compound movement.',           'REPS'),
  ('Lunges',         'STRENGTH', 'Legs & Glutes',   'Bodyweight', 'Unilateral lower-body strength exercise.','REPS'),
  ('Plank',          'STRENGTH', 'Core',            'Bodyweight', 'Isometric core stability hold.',          'DURATION'),
  ('Dumbbell rows',  'STRENGTH', 'Back',            'Dumbbells',  'Upper-back pulling movement with dumbbells.', 'REPS'),
  ('Dumbbell curls', 'STRENGTH', 'Biceps',          'Dumbbells',  'Bicep isolation curl with dumbbells.',    'REPS'),
  ('Walking',        'WALKING',  'Full body',       'None',       'Steady-pace walking session.',            'DURATION'),
  ('Running',        'RUNNING',  'Full body',       'None',       'Outdoor or treadmill running.',           'DISTANCE'),
  ('Cycling',        'CYCLING',  'Legs & Cardio',   'Bicycle',    'Outdoor or stationary cycling.',          'DISTANCE')
) AS v(name, category, muscle_group, equipment, description, metric_type)
WHERE NOT EXISTS (
  SELECT 1 FROM "exercises" e WHERE e.owner_user_id IS NULL AND e.name = v.name
);

-- ============================================================
-- 2. Notification enums
-- ============================================================
CREATE TYPE "ReminderType" AS ENUM (
  'DAILY_LOG_REVIEW',
  'BREAKFAST_LOG',
  'LUNCH_LOG',
  'DINNER_LOG',
  'WATER_INTAKE',
  'SUPPLEMENT',
  'WORKOUT',
  'WEIGHT_RECORDING',
  'SLEEP_LOG',
  'CUSTOM'
);

CREATE TYPE "ReminderFrequency" AS ENUM (
  'DAILY',
  'WEEKDAYS',
  'WEEKENDS',
  'CUSTOM'
);

CREATE TYPE "DeliveryStatus" AS ENUM (
  'SENT',
  'SKIPPED_REVIEWED',
  'SKIPPED_QUIET_HOURS',
  'SKIPPED_DISABLED',
  'SKIPPED_NO_SUBSCRIPTION',
  'FAILED_RETRYABLE',
  'FAILED_PERMANENT'
);

-- ============================================================
-- 3. notification_preferences
-- ============================================================
CREATE TABLE "notification_preferences" (
  "id"                   UUID        NOT NULL DEFAULT gen_random_uuid(),
  "user_id"              UUID        NOT NULL,
  "push_enabled"         BOOLEAN     NOT NULL DEFAULT false,
  "daily_review_enabled" BOOLEAN     NOT NULL DEFAULT true,
  "daily_review_time"    TEXT        NOT NULL DEFAULT '20:45',
  "timezone"             TEXT        NOT NULL DEFAULT 'Asia/Kolkata',
  "quiet_hours_start"    TEXT,
  "quiet_hours_end"      TEXT,
  "created_at"           TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at"           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notification_preferences_user_id_key" UNIQUE ("user_id"),
  CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

ALTER TABLE "notification_preferences" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_preferences" FORCE ROW LEVEL SECURITY;

CREATE POLICY "notification_preferences_user_isolation" ON "notification_preferences"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 4. push_subscriptions
-- ============================================================
CREATE TABLE "push_subscriptions" (
  "id"              UUID        NOT NULL DEFAULT gen_random_uuid(),
  "user_id"         UUID        NOT NULL,
  "endpoint"        TEXT        NOT NULL,
  "p256dh"          TEXT        NOT NULL,
  "auth"            TEXT        NOT NULL,
  "user_agent"      TEXT,
  "device_label"    TEXT,
  "is_active"       BOOLEAN     NOT NULL DEFAULT true,
  "last_success_at" TIMESTAMPTZ,
  "created_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "push_subscriptions_endpoint_key" UNIQUE ("endpoint"),
  CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "push_subscriptions_user_id_is_active_idx" ON "push_subscriptions"("user_id", "is_active");

ALTER TABLE "push_subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "push_subscriptions" FORCE ROW LEVEL SECURITY;

CREATE POLICY "push_subscriptions_user_isolation" ON "push_subscriptions"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 5. reminder_schedules
-- ============================================================
CREATE TABLE "reminder_schedules" (
  "id"             UUID                NOT NULL DEFAULT gen_random_uuid(),
  "user_id"        UUID                NOT NULL,
  "type"           "ReminderType"      NOT NULL,
  "title"          TEXT                NOT NULL,
  "message"        TEXT                NOT NULL,
  "target_route"   TEXT                NOT NULL DEFAULT '/app',
  "scheduled_time" TEXT                NOT NULL DEFAULT '20:45',
  "frequency"      "ReminderFrequency" NOT NULL DEFAULT 'DAILY',
  "weekdays"       INTEGER[]           NOT NULL DEFAULT '{}',
  "timezone"       TEXT                NOT NULL DEFAULT 'Asia/Kolkata',
  "enabled"        BOOLEAN             NOT NULL DEFAULT true,
  "is_custom"      BOOLEAN             NOT NULL DEFAULT false,
  "deleted_at"     TIMESTAMPTZ,
  "created_at"     TIMESTAMPTZ         NOT NULL DEFAULT now(),
  "updated_at"     TIMESTAMPTZ         NOT NULL DEFAULT now(),
  CONSTRAINT "reminder_schedules_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "reminder_schedules_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "reminder_schedules_user_id_enabled_idx" ON "reminder_schedules"("user_id", "enabled");

ALTER TABLE "reminder_schedules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reminder_schedules" FORCE ROW LEVEL SECURITY;

CREATE POLICY "reminder_schedules_user_isolation" ON "reminder_schedules"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 6. notification_deliveries
-- ============================================================
CREATE TABLE "notification_deliveries" (
  "id"              UUID             NOT NULL DEFAULT gen_random_uuid(),
  "user_id"         UUID             NOT NULL,
  "reminder_id"     UUID             NOT NULL,
  "subscription_id" UUID,
  "log_date"        DATE             NOT NULL,
  "scheduled_time"  TEXT             NOT NULL,
  "dispatched_at"   TIMESTAMPTZ      NOT NULL DEFAULT now(),
  "status"          "DeliveryStatus" NOT NULL,
  "error_code"      TEXT,
  "retry_count"     INTEGER          NOT NULL DEFAULT 0,
  "created_at"      TIMESTAMPTZ      NOT NULL DEFAULT now(),
  CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notification_deliveries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
  CONSTRAINT "notification_deliveries_reminder_id_fkey" FOREIGN KEY ("reminder_id") REFERENCES "reminder_schedules"("id") ON DELETE CASCADE,
  CONSTRAINT "notification_deliveries_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "push_subscriptions"("id") ON DELETE SET NULL
);

CREATE INDEX "notification_deliveries_user_id_log_date_idx" ON "notification_deliveries"("user_id", "log_date");
CREATE UNIQUE INDEX "notification_deliveries_dedupe_idx"
  ON "notification_deliveries"("user_id", "reminder_id", "log_date", "subscription_id")
  NULLS NOT DISTINCT;

ALTER TABLE "notification_deliveries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_deliveries" FORCE ROW LEVEL SECURITY;

CREATE POLICY "notification_deliveries_user_isolation" ON "notification_deliveries"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 7. daily_reviews
-- ============================================================
CREATE TABLE "daily_reviews" (
  "id"           UUID        NOT NULL DEFAULT gen_random_uuid(),
  "user_id"      UUID        NOT NULL,
  "log_date"     DATE        NOT NULL,
  "completed_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "created_at"   TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at"   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "daily_reviews_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "daily_reviews_user_id_log_date_key" UNIQUE ("user_id", "log_date"),
  CONSTRAINT "daily_reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "daily_reviews_user_id_log_date_idx" ON "daily_reviews"("user_id", "log_date");

ALTER TABLE "daily_reviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "daily_reviews" FORCE ROW LEVEL SECURITY;

CREATE POLICY "daily_reviews_user_isolation" ON "daily_reviews"
  USING (user_id::text = current_setting('app.current_user_id', true))
  WITH CHECK (user_id::text = current_setting('app.current_user_id', true));

-- ============================================================
-- 8. Grants for app_user
-- ============================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON "notification_preferences" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "push_subscriptions"       TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "reminder_schedules"       TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "notification_deliveries"  TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "daily_reviews"            TO app_user;
