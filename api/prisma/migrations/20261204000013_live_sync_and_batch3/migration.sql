-- Live Watch Auto-Sync Tokens & Batch 3 (PG-Room Recipes)

-- 1. CreateTable: wearable_sync_tokens
CREATE TABLE "wearable_sync_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "token_prefix" TEXT NOT NULL,
    "provider" "WearableProvider" NOT NULL DEFAULT 'HEALTH_CONNECT',
    "device_name" TEXT,
    "last_used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wearable_sync_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "wearable_sync_tokens_token_hash_key" ON "wearable_sync_tokens"("token_hash");
CREATE INDEX "wearable_sync_tokens_user_id_revoked_at_idx" ON "wearable_sync_tokens"("user_id", "revoked_at");

ALTER TABLE "wearable_sync_tokens"
    ADD CONSTRAINT "wearable_sync_tokens_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. CreateTable: recipes
CREATE TABLE "recipes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "prep_type" "FoodPrepType" NOT NULL DEFAULT 'KETTLE',
    "servings_count" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "serving_label" TEXT NOT NULL DEFAULT '1 bowl',
    "total_cooked_grams" DOUBLE PRECISION,
    "notes" TEXT,
    "linked_food_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recipes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "recipes_user_id_created_at_idx" ON "recipes"("user_id", "created_at");

ALTER TABLE "recipes"
    ADD CONSTRAINT "recipes_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "recipes"
    ADD CONSTRAINT "recipes_linked_food_id_fkey"
    FOREIGN KEY ("linked_food_id") REFERENCES "foods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. CreateTable: recipe_ingredients
CREATE TABLE "recipe_ingredients" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "recipe_id" UUID NOT NULL,
    "food_id" UUID NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit_label" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recipe_ingredients_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "recipe_ingredients_user_id_recipe_id_idx" ON "recipe_ingredients"("user_id", "recipe_id");

ALTER TABLE "recipe_ingredients"
    ADD CONSTRAINT "recipe_ingredients_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "recipe_ingredients"
    ADD CONSTRAINT "recipe_ingredients_recipe_id_fkey"
    FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "recipe_ingredients"
    ADD CONSTRAINT "recipe_ingredients_food_id_fkey"
    FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 4. Row Level Security: wearable_sync_tokens (mirrors sessions token-hash lookup pattern)
ALTER TABLE "wearable_sync_tokens" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "wearable_sync_tokens" FORCE ROW LEVEL SECURITY;

CREATE POLICY "wearable_sync_tokens_select_isolation" ON "wearable_sync_tokens"
    FOR SELECT
    USING (
        "user_id"::text = NULLIF(current_setting('app.current_user_id', true), '')
        OR "token_hash" = NULLIF(current_setting('app.current_sync_token_hash', true), '')
    );

CREATE POLICY "wearable_sync_tokens_insert_isolation" ON "wearable_sync_tokens"
    FOR INSERT
    WITH CHECK ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''));

CREATE POLICY "wearable_sync_tokens_update_isolation" ON "wearable_sync_tokens"
    FOR UPDATE
    USING ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''))
    WITH CHECK ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''));

CREATE POLICY "wearable_sync_tokens_delete_isolation" ON "wearable_sync_tokens"
    FOR DELETE
    USING ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''));

-- 5. Row Level Security: recipes & recipe_ingredients
ALTER TABLE "recipes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recipes" FORCE ROW LEVEL SECURITY;

CREATE POLICY "recipes_isolation" ON "recipes"
    USING ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''))
    WITH CHECK ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''));

ALTER TABLE "recipe_ingredients" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recipe_ingredients" FORCE ROW LEVEL SECURITY;

CREATE POLICY "recipe_ingredients_isolation" ON "recipe_ingredients"
    USING ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''))
    WITH CHECK ("user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''));

-- 6. Grants for restricted runtime role app_user
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "wearable_sync_tokens" TO "app_user";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "recipes" TO "app_user";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "recipe_ingredients" TO "app_user";
