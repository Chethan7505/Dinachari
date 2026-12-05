import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import {
  isValidBarcode,
  normalizeOpenFoodFactsProduct,
} from "../domain/barcode.js";
import { computeNutrients, rankFoodSearch } from "../domain/foods.js";
import { inferFoodPrepType } from "../domain/messMenu.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

const uuidParamSchema = z.string().uuid("Invalid food ID");

const foodCategorySchema = z.enum([
  "PROTEIN",
  "FRUIT",
  "VEGETABLE",
  "DAIRY",
  "PULSE",
  "GRAIN",
  "NUTS_SEEDS",
  "PREPARED_DISH",
  "SUPPLEMENT",
  "OTHER",
]);

const foodPrepTypeSchema = z.enum(["NO_COOK", "KETTLE", "STOVE", "READY_TO_EAT"]);

const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: foodCategorySchema.optional(),
  prepType: foodPrepTypeSchema.optional(),
  favoritesOnly: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

const optionalNutrient = z.number().min(0).max(100000).nullable().optional();

const customFoodBodySchema = z.object({
  name: z.string().trim().min(1, "Food name is required").max(120),
  aliases: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
  category: foodCategorySchema,
  dietType: z.enum(["VEG", "EGG", "NON_VEG"]),
  basis: z.enum(["G", "ML"]),
  requiresCooking: z.boolean().default(false),
  prepType: foodPrepTypeSchema.nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  reference: z
    .string()
    .trim()
    .min(1)
    .max(250)
    .default("Package nutrition label / user entry"),
  confidence: z.enum(["LABEL", "DATABASE", "ESTIMATED_RECIPE"]).default("LABEL"),
  nutrients: z.object({
    kcal: z.number().min(0).max(1000),
    protein: z.number().min(0).max(100),
    carbs: optionalNutrient,
    fat: optionalNutrient,
    fibre: optionalNutrient,
    calcium: optionalNutrient,
    iron: optionalNutrient,
    magnesium: optionalNutrient,
    zinc: optionalNutrient,
    potassium: optionalNutrient,
    vit_a: optionalNutrient,
    vit_c: optionalNutrient,
    vit_d: optionalNutrient,
    vit_b12: optionalNutrient,
    folate: optionalNutrient,
    vit_b1: optionalNutrient,
    vit_b2: optionalNutrient,
    vit_b6: optionalNutrient,
  }),
  servings: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(60),
        amountInBasis: z.number().positive().max(5000),
        isDefault: z.boolean().optional(),
      })
    )
    .min(1, "At least one serving is required")
    .max(10),
});

function buildNutrientCreateList(
  nutrients: z.infer<typeof customFoodBodySchema>["nutrients"]
) {
  const list: Array<{ nutrientKey: string; amountPer100: number }> = [];
  for (const [key, val] of Object.entries(nutrients)) {
    if (typeof val === "number" && Number.isFinite(val)) {
      list.push({ nutrientKey: key, amountPer100: val });
    }
  }
  return list;
}

function normalizeServings(
  servings: z.infer<typeof customFoodBodySchema>["servings"]
) {
  const hasDefault = servings.some((s) => s.isDefault);
  return servings.map((s, idx) => ({
    label: s.label,
    amountInBasis: s.amountInBasis,
    isDefault: hasDefault ? Boolean(s.isDefault) : idx === 0,
  }));
}

export function createFoodsRouter(deps: {
  env: AppEnv;
  db: PrismaClient;
  fetchImpl?: typeof fetch;
}): Router {
  const { env, db, fetchImpl = fetch } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  /**
   * Read-only public food catalog for Guest Mode.
   * Strictly returns system-seeded shared foods (ownerUserId: null) — never user-owned custom foods.
   */
  router.get("/foods/public", async (req, res, next) => {
    try {
      const parsed = listQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid food search parameters");
      }
      const { q, category, prepType, limit } = parsed.data;

      const rows = await db.food.findMany({
        where: {
          ownerUserId: null,
          isActive: true,
          ...(category ? { category } : {}),
        },
        include: {
          servings: true,
          nutrients: true,
          nutrition: true,
        },
      });

      let filtered = rows;
      if (prepType) {
        filtered = filtered.filter((f) => inferFoodPrepType(f) === prepType);
      }

      const ranked = rankFoodSearch(filtered, q ?? "").slice(0, limit);
      const items = ranked.map((food) => {
        const defaultServing =
          food.servings.find((s) => s.isDefault) ?? food.servings[0] ?? null;
        const kcalPer100 =
          food.nutrients.find((n) => n.nutrientKey === "kcal")?.amountPer100 ?? null;
        const proteinPer100 =
          food.nutrients.find((n) => n.nutrientKey === "protein")?.amountPer100 ?? null;

        let defaultServingNutrients: { kcal: number | null; protein: number | null } = {
          kcal: null,
          protein: null,
        };
        if (defaultServing) {
          const computed = computeNutrients(
            {
              basis: food.basis,
              servings: food.servings,
              nutrients: food.nutrients,
            },
            1,
            defaultServing.label,
            ["kcal", "protein"]
          );
          defaultServingNutrients = {
            kcal: computed.nutrients.kcal ?? null,
            protein: computed.nutrients.protein ?? null,
          };
        }

        return {
          id: food.id,
          ownerUserId: null,
          name: food.name,
          aliases: food.aliases,
          category: food.category,
          dietType: food.dietType,
          basis: food.basis,
          requiresCooking: food.requiresCooking,
          prepType: inferFoodPrepType(food),
          isFavorite: false,
          confidence: food.nutrition?.confidence ?? null,
          defaultServing,
          kcalPer100,
          proteinPer100,
          defaultServingNutrients,
          perDefaultServing: defaultServingNutrients,
        };
      });

      res.json({ items, foods: items, total: ranked.length, guestPreview: true });
    } catch (err) {
      next(err);
    }
  });

  router.get("/foods", requireAuth, async (req, res, next) => {
    try {
      const parsed = listQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid food search parameters");
      }

      const { q, category, prepType, favoritesOnly, limit } = parsed.data;
      const auth = req.auth!;

      const { foods, favoriteIds } = await withUserDb(
        auth.user.id,
        async (tx) => {
          const [rows, favs] = await Promise.all([
            tx.food.findMany({
              where: {
                isActive: true,
                ...(category ? { category } : {}),
              },
              include: {
                servings: true,
                nutrients: true,
                nutrition: true,
              },
            }),
            typeof tx.userFavoriteFood?.findMany === "function"
              ? tx.userFavoriteFood.findMany({
                  where: { userId: auth.user.id },
                  select: { foodId: true },
                })
              : Promise.resolve([]),
          ]);
          return { foods: rows, favoriteIds: new Set(favs.map((f) => f.foodId)) };
        },
        db
      );

      let filtered = foods;
      if (prepType) {
        filtered = filtered.filter((f) => inferFoodPrepType(f) === prepType);
      }
      if (favoritesOnly) {
        filtered = filtered.filter((f) => favoriteIds.has(f.id));
      }

      const ranked = rankFoodSearch(filtered, q ?? "").slice(0, limit);

      const items = ranked.map((food) => {
        const defaultServing =
          food.servings.find((s) => s.isDefault) ?? food.servings[0] ?? null;
        const kcalPer100 =
          food.nutrients.find((n) => n.nutrientKey === "kcal")?.amountPer100 ?? null;
        const proteinPer100 =
          food.nutrients.find((n) => n.nutrientKey === "protein")?.amountPer100 ?? null;

        let defaultServingNutrients: { kcal: number | null; protein: number | null } = {
          kcal: null,
          protein: null,
        };
        if (defaultServing) {
          const computed = computeNutrients(
            {
              basis: food.basis,
              servings: food.servings,
              nutrients: food.nutrients,
            },
            1,
            defaultServing.label,
            ["kcal", "protein"]
          );
          defaultServingNutrients = {
            kcal: computed.nutrients.kcal ?? null,
            protein: computed.nutrients.protein ?? null,
          };
        }

        return {
          id: food.id,
          ownerUserId: food.ownerUserId,
          name: food.name,
          aliases: food.aliases,
          category: food.category,
          dietType: food.dietType,
          basis: food.basis,
          requiresCooking: food.requiresCooking,
          prepType: inferFoodPrepType(food),
          isFavorite: favoriteIds.has(food.id),
          confidence: food.nutrition?.confidence ?? null,
          defaultServing,
          per100: { kcal: kcalPer100, protein: proteinPer100 },
          perDefaultServing: defaultServingNutrients,
        };
      });

      res.json({ foods: items });
    } catch (err) {
      next(err);
    }
  });

  router.get("/foods/quick-picks", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const result = await withUserDb(
        userId,
        async (tx) => {
          const [favRows, recentMeals] = await Promise.all([
            typeof tx.userFavoriteFood?.findMany === "function"
              ? tx.userFavoriteFood.findMany({
                  where: { userId },
                  orderBy: { createdAt: "desc" },
                  take: 24,
                  include: {
                    food: { include: { servings: true, nutrients: true, nutrition: true } },
                  },
                })
              : Promise.resolve([]),
            tx.meal.findMany({
              where: { userId, deletedAt: null },
              orderBy: { loggedAt: "desc" },
              take: 25,
              include: {
                items: {
                  include: {
                    food: { include: { servings: true, nutrients: true, nutrition: true } },
                  },
                },
              },
            }),
          ]);

          const favIds = new Set(favRows.map((r) => r.foodId));

          const formatQuickFood = (food: {
            id: string;
            ownerUserId: string | null;
            name: string;
            aliases: string[];
            category: string;
            dietType: string;
            basis: "G" | "ML";
            requiresCooking: boolean;
            prepType?: string | null;
            servings: Array<{ id: string; label: string; amountInBasis: number; isDefault: boolean }>;
            nutrients: Array<{ nutrientKey: string; amountPer100: number }>;
            nutrition?: { confidence: string } | null;
          }) => {
            const defaultServing =
              food.servings.find((s) => s.isDefault) ?? food.servings[0] ?? null;
            const kcalPer100 =
              food.nutrients.find((n) => n.nutrientKey === "kcal")?.amountPer100 ?? null;
            const proteinPer100 =
              food.nutrients.find((n) => n.nutrientKey === "protein")?.amountPer100 ?? null;
            let perDefaultServing: { kcal: number | null; protein: number | null } = {
              kcal: null,
              protein: null,
            };
            if (defaultServing) {
              const computed = computeNutrients(
                { basis: food.basis, servings: food.servings, nutrients: food.nutrients },
                1,
                defaultServing.label,
                ["kcal", "protein"]
              );
              perDefaultServing = {
                kcal: computed.nutrients.kcal ?? null,
                protein: computed.nutrients.protein ?? null,
              };
            }
            return {
              id: food.id,
              ownerUserId: food.ownerUserId,
              name: food.name,
              aliases: food.aliases,
              category: food.category,
              dietType: food.dietType,
              basis: food.basis,
              requiresCooking: food.requiresCooking,
              prepType: inferFoodPrepType(food),
              isFavorite: favIds.has(food.id),
              confidence: food.nutrition?.confidence ?? null,
              defaultServing,
              per100: { kcal: kcalPer100, protein: proteinPer100 },
              perDefaultServing,
            };
          };

          const favorites = favRows
            .filter((r) => r.food?.isActive)
            .map((r) => formatQuickFood(r.food));

          const recentMap = new Map<string, ReturnType<typeof formatQuickFood>>();
          for (const meal of recentMeals) {
            for (const item of meal.items) {
              if (!item.food?.isActive) continue;
              if (!recentMap.has(item.foodId)) {
                recentMap.set(item.foodId, formatQuickFood(item.food));
              }
              if (recentMap.size >= 12) break;
            }
            if (recentMap.size >= 12) break;
          }

          return {
            favorites,
            recent: Array.from(recentMap.values()),
          };
        },
        db
      );

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post("/foods/:id/favorite", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        throw new AppError(400, "INVALID_FOOD_ID", "Invalid food ID");
      }
      const userId = req.auth!.user.id;
      await withUserDb(
        userId,
        async (tx) => {
          const food = await tx.food.findFirst({
            where: { id: parsedId.data, isActive: true },
            select: { id: true },
          });
          if (!food) {
            throw new AppError(404, "FOOD_NOT_FOUND", "Food not found");
          }
          await tx.userFavoriteFood.upsert({
            where: { userId_foodId: { userId, foodId: food.id } },
            create: { userId, foodId: food.id },
            update: {},
          });
        },
        db
      );
      res.status(201).json({ ok: true, foodId: parsedId.data, isFavorite: true });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/foods/:id/favorite", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        throw new AppError(400, "INVALID_FOOD_ID", "Invalid food ID");
      }
      const userId = req.auth!.user.id;
      await withUserDb(
        userId,
        async (tx) => {
          await tx.userFavoriteFood.deleteMany({
            where: { userId, foodId: parsedId.data },
          });
        },
        db
      );
      res.json({ ok: true, foodId: parsedId.data, isFavorite: false });
    } catch (err) {
      next(err);
    }
  });

  router.get("/foods/barcode/:code", requireAuth, async (req, res, next) => {
    try {
      const rawCode = typeof req.params["code"] === "string" ? req.params["code"].trim() : "";
      if (!isValidBarcode(rawCode)) {
        throw new AppError(
          400,
          "INVALID_BARCODE",
          "Barcode must be 8 to 14 digits (EAN-8, UPC-A, or EAN-13)"
        );
      }

      // Fixed allowlisted Open Food Facts v2 API endpoint (no user-controlled host or path)
      const endpoint = `https://world.openfoodfacts.org/api/v2/product/${rawCode}.json`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);

      let response: Response;
      try {
        response = await fetchImpl(endpoint, {
          method: "GET",
          headers: {
            "User-Agent": "Dinachari/1.0 (personal-health-pwa)",
            Accept: "application/json",
          },
          signal: controller.signal,
        });
      } catch {
        throw new AppError(
          503,
          "BARCODE_SERVICE_UNAVAILABLE",
          "Could not reach Open Food Facts right now. You can enter the package label manually instead."
        );
      } finally {
        clearTimeout(timeout);
      }

      if (response.status === 404) {
        throw new AppError(
          404,
          "BARCODE_NOT_FOUND",
          "Product not found in Open Food Facts. You can still add it manually from the nutrition label."
        );
      }

      if (!response.ok) {
        throw new AppError(
          503,
          "BARCODE_SERVICE_UNAVAILABLE",
          "Open Food Facts returned an unexpected response. Try again or add manually."
        );
      }

      const payload = (await response.json()) as unknown;
      const suggestion = normalizeOpenFoodFactsProduct(rawCode, payload);
      if (!suggestion) {
        throw new AppError(
          404,
          "BARCODE_NOT_FOUND",
          "Product not found in Open Food Facts. You can add it manually from the package label."
        );
      }

      res.json({ product: suggestion });
    } catch (err) {
      next(err);
    }
  });

  router.get("/foods/:id", requireAuth, async (req, res, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        throw new AppError(400, "INVALID_FOOD_ID", "Invalid food ID");
      }

      const auth = req.auth!;
      const food = await withUserDb(
        auth.user.id,
        (tx) =>
          tx.food.findFirst({
            where: { id: parsedId.data, isActive: true },
            include: {
              nutrients: {
                include: { nutrient: true },
              },
              nutrition: true,
              servings: true,
            },
          }),
        db
      );

      if (!food) {
        throw new AppError(404, "FOOD_NOT_FOUND", "Food not found");
      }

      res.json({ food });
    } catch (err) {
      next(err);
    }
  });

  router.post("/foods", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsed = customFoodBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid custom food payload", {
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        });
      }

      const body = parsed.data;
      const auth = req.auth!;

      const food = await withUserDb(
        auth.user.id,
        (tx) =>
          tx.food.create({
            data: {
              ownerUserId: auth.user.id,
              name: body.name,
              aliases: body.aliases,
              category: body.category,
              dietType: body.dietType,
              basis: body.basis,
              requiresCooking: body.requiresCooking,
              prepType: body.prepType ?? null,
              notes: body.notes ?? null,
              isActive: true,
              nutrition: {
                create: {
                  reference: body.reference,
                  confidence: body.confidence,
                  notes: body.notes ?? null,
                },
              },
              nutrients: {
                create: buildNutrientCreateList(body.nutrients),
              },
              servings: {
                create: normalizeServings(body.servings),
              },
            },
            include: {
              nutrients: { include: { nutrient: true } },
              nutrition: true,
              servings: true,
            },
          }),
        db
      );

      res.status(201).json({ food });
    } catch (err) {
      next(err);
    }
  });

  router.put("/foods/:id", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        throw new AppError(400, "INVALID_FOOD_ID", "Invalid food ID");
      }

      const parsed = customFoodBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid custom food payload", {
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        });
      }

      const body = parsed.data;
      const auth = req.auth!;

      const updated = await withUserDb(
        auth.user.id,
        async (tx) => {
          const existing = await tx.food.findFirst({
            where: { id: parsedId.data },
            select: { id: true, ownerUserId: true },
          });
          if (!existing) {
            throw new AppError(404, "FOOD_NOT_FOUND", "Food not found");
          }
          if (existing.ownerUserId === null) {
            throw new AppError(
              403,
              "SHARED_FOOD_IMMUTABLE",
              "Shared foods cannot be modified"
            );
          }
          if (existing.ownerUserId !== auth.user.id) {
            throw new AppError(404, "FOOD_NOT_FOUND", "Food not found");
          }

          return tx.food.update({
            where: { id: existing.id },
            data: {
              name: body.name,
              aliases: body.aliases,
              category: body.category,
              dietType: body.dietType,
              basis: body.basis,
              requiresCooking: body.requiresCooking,
              notes: body.notes ?? null,
              nutrition: {
                upsert: {
                  update: {
                    reference: body.reference,
                    confidence: body.confidence,
                    notes: body.notes ?? null,
                  },
                  create: {
                    reference: body.reference,
                    confidence: body.confidence,
                    notes: body.notes ?? null,
                  },
                },
              },
              nutrients: {
                deleteMany: {},
                create: buildNutrientCreateList(body.nutrients),
              },
              servings: {
                deleteMany: {},
                create: normalizeServings(body.servings),
              },
            },
            include: {
              nutrients: { include: { nutrient: true } },
              nutrition: true,
              servings: true,
            },
          });
        },
        db
      );

      res.json({ food: updated });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/foods/:id", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        throw new AppError(400, "INVALID_FOOD_ID", "Invalid food ID");
      }

      const auth = req.auth!;
      await withUserDb(
        auth.user.id,
        async (tx) => {
          const existing = await tx.food.findFirst({
            where: { id: parsedId.data },
            select: { id: true, ownerUserId: true },
          });
          if (!existing) {
            throw new AppError(404, "FOOD_NOT_FOUND", "Food not found");
          }
          if (existing.ownerUserId === null) {
            throw new AppError(
              403,
              "SHARED_FOOD_IMMUTABLE",
              "Shared foods cannot be deleted"
            );
          }
          if (existing.ownerUserId !== auth.user.id) {
            throw new AppError(404, "FOOD_NOT_FOUND", "Food not found");
          }

          await tx.food.update({
            where: { id: existing.id },
            data: { isActive: false },
          });
        },
        db
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
