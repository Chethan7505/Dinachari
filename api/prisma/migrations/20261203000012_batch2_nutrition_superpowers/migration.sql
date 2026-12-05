-- Batch 2: Food Prep Types, User Favorite Foods, and Monthly PG / Mess Menu Calendar

CREATE TYPE "FoodPrepType" AS ENUM ('NO_COOK', 'KETTLE', 'STOVE', 'READY_TO_EAT');

ALTER TABLE "foods" ADD COLUMN IF NOT EXISTS "prep_type" "FoodPrepType";

CREATE TABLE "user_favorite_foods" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "food_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_favorite_foods_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mess_menus" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "cycle_weeks" INTEGER NOT NULL DEFAULT 1,
    "cycle_start_date" DATE NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "mess_menus_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mess_menu_slots" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "menu_id" UUID NOT NULL,
    "week_index" INTEGER NOT NULL DEFAULT 0,
    "day_of_week" INTEGER NOT NULL,
    "meal_type" "MealType" NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "mess_menu_slots_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mess_menu_slot_items" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "slot_id" UUID NOT NULL,
    "food_id" UUID NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit_label" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mess_menu_slot_items_pkey" PRIMARY KEY ("id")
);

-- Indexes & Uniqueness
CREATE UNIQUE INDEX "user_favorite_foods_user_id_food_id_key" ON "user_favorite_foods"("user_id", "food_id");
CREATE INDEX "user_favorite_foods_user_id_created_at_idx" ON "user_favorite_foods"("user_id", "created_at");

CREATE INDEX "mess_menus_user_id_is_active_idx" ON "mess_menus"("user_id", "is_active");

CREATE UNIQUE INDEX "mess_menu_slots_menu_id_week_index_day_of_week_meal_type_key"
  ON "mess_menu_slots"("menu_id", "week_index", "day_of_week", "meal_type");
CREATE INDEX "mess_menu_slots_user_id_menu_id_idx" ON "mess_menu_slots"("user_id", "menu_id");

CREATE INDEX "mess_menu_slot_items_user_id_slot_id_idx" ON "mess_menu_slot_items"("user_id", "slot_id");

-- Foreign Keys
ALTER TABLE "user_favorite_foods" ADD CONSTRAINT "user_favorite_foods_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_favorite_foods" ADD CONSTRAINT "user_favorite_foods_food_id_fkey"
  FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mess_menus" ADD CONSTRAINT "mess_menus_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mess_menu_slots" ADD CONSTRAINT "mess_menu_slots_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mess_menu_slots" ADD CONSTRAINT "mess_menu_slots_menu_id_fkey"
  FOREIGN KEY ("menu_id") REFERENCES "mess_menus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "mess_menu_slot_items" ADD CONSTRAINT "mess_menu_slot_items_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mess_menu_slot_items" ADD CONSTRAINT "mess_menu_slot_items_slot_id_fkey"
  FOREIGN KEY ("slot_id") REFERENCES "mess_menu_slots"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mess_menu_slot_items" ADD CONSTRAINT "mess_menu_slot_items_food_id_fkey"
  FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security (ENABLE + FORCE) & app_user grants
ALTER TABLE "user_favorite_foods" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_favorite_foods" FORCE ROW LEVEL SECURITY;
CREATE POLICY "user_favorite_foods_user_isolation" ON "user_favorite_foods"
  USING ("user_id" = current_setting('app.current_user_id', true)::uuid)
  WITH CHECK ("user_id" = current_setting('app.current_user_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "user_favorite_foods" TO "app_user";

ALTER TABLE "mess_menus" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mess_menus" FORCE ROW LEVEL SECURITY;
CREATE POLICY "mess_menus_user_isolation" ON "mess_menus"
  USING ("user_id" = current_setting('app.current_user_id', true)::uuid)
  WITH CHECK ("user_id" = current_setting('app.current_user_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "mess_menus" TO "app_user";

ALTER TABLE "mess_menu_slots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mess_menu_slots" FORCE ROW LEVEL SECURITY;
CREATE POLICY "mess_menu_slots_user_isolation" ON "mess_menu_slots"
  USING ("user_id" = current_setting('app.current_user_id', true)::uuid)
  WITH CHECK ("user_id" = current_setting('app.current_user_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "mess_menu_slots" TO "app_user";

ALTER TABLE "mess_menu_slot_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "mess_menu_slot_items" FORCE ROW LEVEL SECURITY;
CREATE POLICY "mess_menu_slot_items_user_isolation" ON "mess_menu_slot_items"
  USING ("user_id" = current_setting('app.current_user_id', true)::uuid)
  WITH CHECK ("user_id" = current_setting('app.current_user_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "mess_menu_slot_items" TO "app_user";
