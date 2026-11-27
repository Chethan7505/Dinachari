-- CreateEnum
CREATE TYPE "HabitKind" AS ENUM ('DAILY', 'WEEKLY');

-- CreateTable
CREATE TABLE "habit_definitions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "kind" "HabitKind" NOT NULL,
    "target_count" INTEGER,
    "icon" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "habit_definitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "habit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "habit_key" TEXT NOT NULL,
    "log_date" DATE NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "alternative_key" TEXT,
    "source" "RecordSource" NOT NULL DEFAULT 'MANUAL',
    "client_request_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "habit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hydration_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "amount_ml" INTEGER NOT NULL,
    "logged_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "log_date" DATE NOT NULL,
    "source" "RecordSource" NOT NULL DEFAULT 'MANUAL',
    "client_request_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hydration_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "habit_definitions_user_id_key_key" ON "habit_definitions"("user_id", "key");
CREATE INDEX "habit_definitions_user_id_kind_sort_order_idx" ON "habit_definitions"("user_id", "kind", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "habit_logs_user_id_client_request_id_key" ON "habit_logs"("user_id", "client_request_id");
CREATE INDEX "habit_logs_user_id_log_date_idx" ON "habit_logs"("user_id", "log_date");
CREATE INDEX "habit_logs_user_id_habit_key_log_date_idx" ON "habit_logs"("user_id", "habit_key", "log_date");

-- CreateIndex
CREATE UNIQUE INDEX "hydration_entries_user_id_client_request_id_key" ON "hydration_entries"("user_id", "client_request_id");
CREATE INDEX "hydration_entries_user_id_log_date_idx" ON "hydration_entries"("user_id", "log_date");

-- AddForeignKey
ALTER TABLE "habit_definitions" ADD CONSTRAINT "habit_definitions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "habit_logs" ADD CONSTRAINT "habit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "hydration_entries" ADD CONSTRAINT "hydration_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security
ALTER TABLE "habit_definitions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "habit_definitions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "habit_definitions_isolation" ON "habit_definitions"
    USING ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''))
    WITH CHECK ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''));

ALTER TABLE "habit_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "habit_logs" FORCE ROW LEVEL SECURITY;
CREATE POLICY "habit_logs_isolation" ON "habit_logs"
    USING ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''))
    WITH CHECK ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''));

ALTER TABLE "hydration_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "hydration_entries" FORCE ROW LEVEL SECURITY;
CREATE POLICY "hydration_entries_isolation" ON "hydration_entries"
    USING ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''))
    WITH CHECK ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''));

-- Grants for restricted runtime role app_user
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "habit_definitions", "habit_logs", "hydration_entries" TO "app_user";
