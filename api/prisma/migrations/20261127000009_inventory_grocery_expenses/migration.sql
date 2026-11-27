-- Migration: 20261127000009_inventory_grocery_expenses
-- Adds append-only Inventory Ledger, Grocery List, and Food Expense Tracking
-- All tables have ENABLE + FORCE ROW LEVEL SECURITY and app_user grants.

CREATE TYPE "InventoryLedgerEntryType" AS ENUM (
  'PURCHASE',
  'CONSUMPTION',
  'ADJUSTMENT',
  'EXPIRED_WASTE'
);

CREATE TYPE "GroceryStatus" AS ENUM (
  'PENDING',
  'PURCHASED',
  'DISMISSED'
);

CREATE TYPE "ExpenseCategory" AS ENUM (
  'GROCERIES',
  'PG_MESS',
  'EATING_OUT',
  'SUPPLEMENTS',
  'PROTEIN_STAPLES',
  'FRUITS_VEG',
  'DAIRY',
  'OTHER'
);

-- ============================================================
-- 1. inventory_items
-- ============================================================
CREATE TABLE "inventory_items" (
  "id"                  UUID             NOT NULL DEFAULT gen_random_uuid(),
  "user_id"             UUID             NOT NULL,
  "food_id"             UUID,
  "name"                TEXT             NOT NULL,
  "category"            "FoodCategory"   NOT NULL,
  "unit"                TEXT             NOT NULL,
  "low_stock_threshold" DOUBLE PRECISION,
  "auto_deduct_on_meal" BOOLEAN          NOT NULL DEFAULT false,
  "is_active"           BOOLEAN          NOT NULL DEFAULT true,
  "notes"               TEXT,
  "deleted_at"          TIMESTAMPTZ,
  "created_at"          TIMESTAMPTZ      NOT NULL DEFAULT now(),
  "updated_at"          TIMESTAMPTZ      NOT NULL DEFAULT now(),
  CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "inventory_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
  CONSTRAINT "inventory_items_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE SET NULL
);

CREATE INDEX "inventory_items_user_id_is_active_idx" ON "inventory_items"("user_id", "is_active");
CREATE INDEX "inventory_items_user_id_food_id_idx"   ON "inventory_items"("user_id", "food_id");

ALTER TABLE "inventory_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inventory_items" FORCE ROW LEVEL SECURITY;

CREATE POLICY "inventory_items_user_isolation" ON "inventory_items"
  USING (user_id = current_setting('app.current_user_id', true)::uuid)
  WITH CHECK (user_id = current_setting('app.current_user_id', true)::uuid);

-- ============================================================
-- 2. expense_entries (created before inventory_ledger_entries for FK)
-- ============================================================
CREATE TABLE "expense_entries" (
  "id"                UUID              NOT NULL DEFAULT gen_random_uuid(),
  "user_id"           UUID              NOT NULL,
  "log_date"          DATE              NOT NULL,
  "purchased_at"      TIMESTAMPTZ       NOT NULL DEFAULT now(),
  "amount_inr"        DOUBLE PRECISION  NOT NULL,
  "category"          "ExpenseCategory" NOT NULL,
  "item_name"         TEXT              NOT NULL,
  "vendor"            TEXT,
  "notes"             TEXT,
  "source"            "RecordSource"    NOT NULL DEFAULT 'MANUAL',
  "client_request_id" TEXT              NOT NULL,
  "deleted_at"        TIMESTAMPTZ,
  "created_at"        TIMESTAMPTZ       NOT NULL DEFAULT now(),
  "updated_at"        TIMESTAMPTZ       NOT NULL DEFAULT now(),
  CONSTRAINT "expense_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "expense_entries_user_id_client_request_id_key" UNIQUE ("user_id", "client_request_id"),
  CONSTRAINT "expense_entries_amount_check" CHECK ("amount_inr" > 0),
  CONSTRAINT "expense_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE
);

CREATE INDEX "expense_entries_user_id_log_date_idx" ON "expense_entries"("user_id", "log_date");

ALTER TABLE "expense_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "expense_entries" FORCE ROW LEVEL SECURITY;

CREATE POLICY "expense_entries_user_isolation" ON "expense_entries"
  USING (user_id = current_setting('app.current_user_id', true)::uuid)
  WITH CHECK (user_id = current_setting('app.current_user_id', true)::uuid);

-- ============================================================
-- 3. inventory_ledger_entries (append-only)
-- ============================================================
CREATE TABLE "inventory_ledger_entries" (
  "id"                UUID                       NOT NULL DEFAULT gen_random_uuid(),
  "user_id"           UUID                       NOT NULL,
  "inventory_item_id" UUID                       NOT NULL,
  "entry_type"        "InventoryLedgerEntryType" NOT NULL,
  "quantity_delta"    DOUBLE PRECISION           NOT NULL,
  "unit"              TEXT                       NOT NULL,
  "occurred_at"       TIMESTAMPTZ                NOT NULL DEFAULT now(),
  "log_date"          DATE                       NOT NULL,
  "expiry_date"       DATE,
  "meal_item_id"      UUID,
  "expense_id"        UUID,
  "source"            "RecordSource"             NOT NULL DEFAULT 'MANUAL',
  "client_request_id" TEXT                       NOT NULL,
  "notes"             TEXT,
  "created_at"        TIMESTAMPTZ                NOT NULL DEFAULT now(),
  CONSTRAINT "inventory_ledger_entries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "inventory_ledger_entries_user_id_client_request_id_key" UNIQUE ("user_id", "client_request_id"),
  CONSTRAINT "inventory_ledger_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
  CONSTRAINT "inventory_ledger_entries_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE CASCADE,
  CONSTRAINT "inventory_ledger_entries_meal_item_id_fkey" FOREIGN KEY ("meal_item_id") REFERENCES "meal_items"("id") ON DELETE SET NULL,
  CONSTRAINT "inventory_ledger_entries_expense_id_fkey" FOREIGN KEY ("expense_id") REFERENCES "expense_entries"("id") ON DELETE SET NULL
);

CREATE INDEX "inventory_ledger_user_item_date_idx" ON "inventory_ledger_entries"("user_id", "inventory_item_id", "log_date");
CREATE UNIQUE INDEX "inventory_ledger_meal_item_dedupe_idx"
  ON "inventory_ledger_entries"("user_id", "meal_item_id")
  WHERE "meal_item_id" IS NOT NULL;

ALTER TABLE "inventory_ledger_entries" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "inventory_ledger_entries" FORCE ROW LEVEL SECURITY;

CREATE POLICY "inventory_ledger_entries_user_isolation" ON "inventory_ledger_entries"
  USING (user_id = current_setting('app.current_user_id', true)::uuid)
  WITH CHECK (user_id = current_setting('app.current_user_id', true)::uuid);

-- ============================================================
-- 4. grocery_list_items
-- ============================================================
CREATE TABLE "grocery_list_items" (
  "id"                 UUID             NOT NULL DEFAULT gen_random_uuid(),
  "user_id"            UUID             NOT NULL,
  "inventory_item_id"  UUID,
  "food_id"            UUID,
  "name"               TEXT             NOT NULL,
  "category"           "FoodCategory"   NOT NULL,
  "quantity"           DOUBLE PRECISION NOT NULL,
  "unit"               TEXT             NOT NULL,
  "estimated_cost_inr" DOUBLE PRECISION,
  "status"             "GroceryStatus"  NOT NULL DEFAULT 'PENDING',
  "notes"              TEXT,
  "client_request_id"  TEXT             NOT NULL,
  "created_at"         TIMESTAMPTZ      NOT NULL DEFAULT now(),
  "updated_at"         TIMESTAMPTZ      NOT NULL DEFAULT now(),
  CONSTRAINT "grocery_list_items_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "grocery_list_items_user_id_client_request_id_key" UNIQUE ("user_id", "client_request_id"),
  CONSTRAINT "grocery_list_items_quantity_check" CHECK ("quantity" > 0),
  CONSTRAINT "grocery_list_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
  CONSTRAINT "grocery_list_items_item_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "inventory_items"("id") ON DELETE SET NULL,
  CONSTRAINT "grocery_list_items_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE SET NULL
);

CREATE INDEX "grocery_list_items_user_id_status_idx" ON "grocery_list_items"("user_id", "status");

ALTER TABLE "grocery_list_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "grocery_list_items" FORCE ROW LEVEL SECURITY;

CREATE POLICY "grocery_list_items_user_isolation" ON "grocery_list_items"
  USING (user_id = current_setting('app.current_user_id', true)::uuid)
  WITH CHECK (user_id = current_setting('app.current_user_id', true)::uuid);

-- ============================================================
-- 5. Grants for app_user
-- ============================================================
GRANT SELECT, INSERT, UPDATE, DELETE ON "inventory_items"          TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "inventory_ledger_entries" TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "grocery_list_items"       TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON "expense_entries"          TO app_user;
