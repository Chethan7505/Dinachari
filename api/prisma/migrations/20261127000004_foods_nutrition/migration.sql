-- CreateEnum
CREATE TYPE "NutrientKind" AS ENUM ('MACRO', 'MICRO');
CREATE TYPE "FoodCategory" AS ENUM (
    'PROTEIN',
    'FRUIT',
    'VEGETABLE',
    'DAIRY',
    'PULSE',
    'GRAIN',
    'NUTS_SEEDS',
    'PREPARED_DISH',
    'SUPPLEMENT',
    'OTHER'
);
CREATE TYPE "FoodDietType" AS ENUM ('VEG', 'EGG', 'NON_VEG');
CREATE TYPE "FoodBasis" AS ENUM ('G', 'ML');
CREATE TYPE "NutritionConfidence" AS ENUM ('LABEL', 'DATABASE', 'ESTIMATED_RECIPE');

-- CreateTable
CREATE TABLE "nutrients" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "kind" "NutrientKind" NOT NULL,

    CONSTRAINT "nutrients_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "foods" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_user_id" UUID,
    "name" TEXT NOT NULL,
    "aliases" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "category" "FoodCategory" NOT NULL,
    "diet_type" "FoodDietType" NOT NULL,
    "basis" "FoodBasis" NOT NULL,
    "requires_cooking" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "foods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_nutrient_values" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "food_id" UUID NOT NULL,
    "nutrient_key" TEXT NOT NULL,
    "amount_per_100" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "food_nutrient_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_nutrition" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "food_id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "confidence" "NutritionConfidence" NOT NULL,
    "notes" TEXT,

    CONSTRAINT "food_nutrition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_servings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "food_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "amount_in_basis" DOUBLE PRECISION NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "food_servings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "foods_owner_user_id_is_active_idx" ON "foods"("owner_user_id", "is_active");
CREATE INDEX "foods_category_is_active_idx" ON "foods"("category", "is_active");
CREATE UNIQUE INDEX "food_nutrient_values_food_id_nutrient_key_key" ON "food_nutrient_values"("food_id", "nutrient_key");
CREATE INDEX "food_nutrient_values_nutrient_key_idx" ON "food_nutrient_values"("nutrient_key");
CREATE UNIQUE INDEX "food_nutrition_food_id_key" ON "food_nutrition"("food_id");
CREATE INDEX "food_servings_food_id_idx" ON "food_servings"("food_id");

-- AddForeignKey
ALTER TABLE "foods" ADD CONSTRAINT "foods_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "food_nutrient_values" ADD CONSTRAINT "food_nutrient_values_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "food_nutrient_values" ADD CONSTRAINT "food_nutrient_values_nutrient_key_fkey" FOREIGN KEY ("nutrient_key") REFERENCES "nutrients"("key") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "food_nutrition" ADD CONSTRAINT "food_nutrition_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "food_servings" ADD CONSTRAINT "food_servings_food_id_fkey" FOREIGN KEY ("food_id") REFERENCES "foods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Row Level Security: nutrients (shared read-only lookup)
ALTER TABLE "nutrients" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "nutrients" FORCE ROW LEVEL SECURITY;
CREATE POLICY "nutrients_select_all" ON "nutrients" FOR SELECT USING (true);

-- Row Level Security: foods (shared readable by all, writable only by owner/migration role; custom owned by user)
ALTER TABLE "foods" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "foods" FORCE ROW LEVEL SECURITY;
CREATE POLICY "foods_select_shared_or_owned" ON "foods"
    FOR SELECT
    USING (
        "owner_user_id" IS NULL
        OR "owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), '')
    );
CREATE POLICY "foods_insert_owned_only" ON "foods"
    FOR INSERT
    WITH CHECK (
        "owner_user_id" IS NOT NULL
        AND "owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), '')
    );
CREATE POLICY "foods_update_owned_only" ON "foods"
    FOR UPDATE
    USING (
        "owner_user_id" IS NOT NULL
        AND "owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), '')
    )
    WITH CHECK (
        "owner_user_id" IS NOT NULL
        AND "owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), '')
    );
CREATE POLICY "foods_delete_owned_only" ON "foods"
    FOR DELETE
    USING (
        "owner_user_id" IS NOT NULL
        AND "owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), '')
    );

-- Row Level Security: child tables inherit parent food ownership
ALTER TABLE "food_nutrient_values" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "food_nutrient_values" FORCE ROW LEVEL SECURITY;
CREATE POLICY "food_nutrient_values_select" ON "food_nutrient_values"
    FOR SELECT
    USING (EXISTS (
        SELECT 1 FROM "foods" f WHERE f."id" = "food_id"
        AND (f."owner_user_id" IS NULL OR f."owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''))
    ));
CREATE POLICY "food_nutrient_values_write_owned" ON "food_nutrient_values"
    FOR ALL
    USING (EXISTS (
        SELECT 1 FROM "foods" f WHERE f."id" = "food_id"
        AND f."owner_user_id" IS NOT NULL
        AND f."owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), '')
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM "foods" f WHERE f."id" = "food_id"
        AND f."owner_user_id" IS NOT NULL
        AND f."owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), '')
    ));

ALTER TABLE "food_nutrition" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "food_nutrition" FORCE ROW LEVEL SECURITY;
CREATE POLICY "food_nutrition_select" ON "food_nutrition"
    FOR SELECT
    USING (EXISTS (
        SELECT 1 FROM "foods" f WHERE f."id" = "food_id"
        AND (f."owner_user_id" IS NULL OR f."owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''))
    ));
CREATE POLICY "food_nutrition_write_owned" ON "food_nutrition"
    FOR ALL
    USING (EXISTS (
        SELECT 1 FROM "foods" f WHERE f."id" = "food_id"
        AND f."owner_user_id" IS NOT NULL
        AND f."owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), '')
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM "foods" f WHERE f."id" = "food_id"
        AND f."owner_user_id" IS NOT NULL
        AND f."owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), '')
    ));

ALTER TABLE "food_servings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "food_servings" FORCE ROW LEVEL SECURITY;
CREATE POLICY "food_servings_select" ON "food_servings"
    FOR SELECT
    USING (EXISTS (
        SELECT 1 FROM "foods" f WHERE f."id" = "food_id"
        AND (f."owner_user_id" IS NULL OR f."owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), ''))
    ));
CREATE POLICY "food_servings_write_owned" ON "food_servings"
    FOR ALL
    USING (EXISTS (
        SELECT 1 FROM "foods" f WHERE f."id" = "food_id"
        AND f."owner_user_id" IS NOT NULL
        AND f."owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), '')
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM "foods" f WHERE f."id" = "food_id"
        AND f."owner_user_id" IS NOT NULL
        AND f."owner_user_id"::text = NULLIF(current_setting('app.current_user_id', true), '')
    ));

-- Grants for restricted runtime role app_user
GRANT SELECT ON TABLE "nutrients" TO "app_user";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "foods", "food_nutrient_values", "food_nutrition", "food_servings" TO "app_user";
