import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import { computeRecipeNutrition } from "../domain/recipes.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

const uuidSchema = z.string().uuid("Invalid recipe ID");

const createRecipeSchema = z.object({
  name: z.string().trim().min(1, "Recipe name is required").max(120),
  prepType: z.enum(["NO_COOK", "KETTLE", "STOVE", "READY_TO_EAT"]).default("KETTLE"),
  servingsCount: z.number().positive().max(50).default(1),
  servingLabel: z.string().trim().min(1).max(60).default("1 bowl"),
  totalCookedGrams: z.number().positive().max(10000).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  ingredients: z
    .array(
      z.object({
        foodId: z.string().uuid("Invalid ingredient food ID"),
        quantity: z.number().positive().max(5000),
        unitLabel: z.string().trim().min(1).max(60),
      })
    )
    .min(1, "Add at least one ingredient")
    .max(20),
});

export function createRecipesRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  // GET /api/recipes
  router.get("/recipes", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const recipes = await withUserDb(
        userId,
        async (tx) => {
          const rows = await tx.recipe.findMany({
            where: { userId },
            orderBy: { createdAt: "desc" },
            include: {
              ingredients: {
                orderBy: { sortOrder: "asc" },
                include: {
                  food: {
                    include: {
                      servings: true,
                      nutrients: true,
                    },
                  },
                },
              },
            },
          });

          return rows.map((recipe) => {
            const calc = computeRecipeNutrition(
              recipe.ingredients
                .filter((i) => i.food)
                .map((i) => ({
                  foodName: i.food.name,
                  dietType: i.food.dietType,
                  basis: i.food.basis,
                  servings: i.food.servings,
                  nutrients: i.food.nutrients,
                  quantity: i.quantity,
                  unitLabel: i.unitLabel,
                })),
              recipe.servingsCount,
              recipe.totalCookedGrams
            );

            return {
              id: recipe.id,
              name: recipe.name,
              prepType: recipe.prepType,
              servingsCount: recipe.servingsCount,
              servingLabel: recipe.servingLabel,
              totalCookedGrams: recipe.totalCookedGrams,
              servingGrams: calc.servingGrams,
              dietType: calc.dietType,
              notes: recipe.notes,
              linkedFoodId: recipe.linkedFoodId,
              perServing: {
                kcal: calc.perServingNutrients["kcal"] ?? null,
                protein: calc.perServingNutrients["protein"] ?? null,
                carbs: calc.perServingNutrients["carbs"] ?? null,
                fat: calc.perServingNutrients["fat"] ?? null,
                fibre: calc.perServingNutrients["fibre"] ?? null,
              },
              unknownKeys: calc.unknownKeys,
              ingredients: recipe.ingredients.map((i) => ({
                id: i.id,
                foodId: i.foodId,
                foodName: i.food?.name ?? "Unknown food",
                quantity: i.quantity,
                unitLabel: i.unitLabel,
              })),
              createdAt: recipe.createdAt.toISOString(),
            };
          });
        },
        db
      );

      res.json({ recipes });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/recipes (creates recipe + linked custom Food so it works directly in LogMealSheet & EatNext)
  router.post("/recipes", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const parsed = createRecipeSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid recipe payload", parsed.error.flatten());
      }

      const data = parsed.data;
      const created = await withUserDb(
        userId,
        async (tx) => {
          const uniqueFoodIds = Array.from(new Set(data.ingredients.map((i) => i.foodId)));
          const foods = await tx.food.findMany({
            where: {
              id: { in: uniqueFoodIds },
              isActive: true,
            },
            include: {
              servings: true,
              nutrients: true,
            },
          });

          const foodMap = new Map(foods.map((f) => [f.id, f]));
          for (const ing of data.ingredients) {
            if (!foodMap.has(ing.foodId)) {
              throw new AppError(404, "FOOD_NOT_FOUND", "One or more selected ingredients were not found");
            }
          }

          const calc = computeRecipeNutrition(
            data.ingredients.map((ing) => {
              const f = foodMap.get(ing.foodId)!;
              return {
                foodName: f.name,
                dietType: f.dietType,
                basis: f.basis,
                servings: f.servings,
                nutrients: f.nutrients,
                quantity: ing.quantity,
                unitLabel: ing.unitLabel,
              };
            }),
            data.servingsCount,
            data.totalCookedGrams
          );

          const nutrientCreates: Array<{ nutrientKey: string; amountPer100: number }> = [];
          for (const [key, val] of Object.entries(calc.per100gNutrients)) {
            if (typeof val === "number" && Number.isFinite(val)) {
              nutrientCreates.push({ nutrientKey: key, amountPer100: val });
            }
          }

          const linkedFood = await tx.food.create({
            data: {
              ownerUserId: userId,
              name: data.name,
              aliases: ["recipe", "homemade"],
              category: "PREPARED_DISH",
              dietType: calc.dietType,
              basis: "G",
              requiresCooking: data.prepType === "STOVE" || data.prepType === "KETTLE",
              prepType: data.prepType,
              notes: data.notes ?? "Custom PG/home recipe (approx. sum of ingredients)",
              isActive: true,
              nutrition: {
                create: {
                  reference: "User recipe (sum of ingredients)",
                  confidence: "ESTIMATED_RECIPE",
                  notes:
                    calc.unknownKeys.length > 0
                      ? `Some ingredients lack micronutrient data (${calc.unknownKeys.slice(0, 4).join(", ")})`
                      : "Calculated from saved ingredients",
                },
              },
              nutrients: {
                create: nutrientCreates,
              },
              servings: {
                create: [
                  {
                    label: data.servingLabel,
                    amountInBasis: calc.servingGrams,
                    isDefault: true,
                  },
                ],
              },
            },
          });

          const recipe = await tx.recipe.create({
            data: {
              userId,
              name: data.name,
              prepType: data.prepType,
              servingsCount: data.servingsCount,
              servingLabel: data.servingLabel,
              totalCookedGrams: data.totalCookedGrams ?? calc.effectiveTotalGrams,
              notes: data.notes ?? null,
              linkedFoodId: linkedFood.id,
              ingredients: {
                create: data.ingredients.map((ing, idx) => ({
                  userId,
                  foodId: ing.foodId,
                  quantity: ing.quantity,
                  unitLabel: ing.unitLabel,
                  sortOrder: idx,
                })),
              },
            },
            include: {
              ingredients: {
                orderBy: { sortOrder: "asc" },
                include: { food: { select: { name: true } } },
              },
            },
          });

          return {
            id: recipe.id,
            name: recipe.name,
            prepType: recipe.prepType,
            servingsCount: recipe.servingsCount,
            servingLabel: recipe.servingLabel,
            totalCookedGrams: recipe.totalCookedGrams,
            servingGrams: calc.servingGrams,
            dietType: calc.dietType,
            notes: recipe.notes,
            linkedFoodId: linkedFood.id,
            perServing: {
              kcal: calc.perServingNutrients["kcal"] ?? null,
              protein: calc.perServingNutrients["protein"] ?? null,
              carbs: calc.perServingNutrients["carbs"] ?? null,
              fat: calc.perServingNutrients["fat"] ?? null,
              fibre: calc.perServingNutrients["fibre"] ?? null,
            },
            unknownKeys: calc.unknownKeys,
            ingredients: recipe.ingredients.map((i) => ({
              id: i.id,
              foodId: i.foodId,
              foodName: i.food?.name ?? "Ingredient",
              quantity: i.quantity,
              unitLabel: i.unitLabel,
            })),
            createdAt: recipe.createdAt.toISOString(),
          };
        },
        db
      );

      res.status(201).json({ recipe: created });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/recipes/:id
  router.delete("/recipes/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const parsedId = uuidSchema.safeParse(req.params["id"]);
      if (!parsedId.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid recipe ID");
      }

      await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.recipe.findFirst({
            where: { id: parsedId.data, userId },
            select: { id: true, linkedFoodId: true },
          });
          if (!existing) {
            throw new AppError(404, "NOT_FOUND", "Recipe not found");
          }

          await tx.recipe.delete({ where: { id: existing.id } });
          if (existing.linkedFoodId) {
            await tx.food.updateMany({
              where: { id: existing.linkedFoodId, ownerUserId: userId },
              data: { isActive: false },
            });
          }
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
