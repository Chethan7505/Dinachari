import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import { DEFAULT_TIMEZONE, getLocalDateString, parseDateStringToUtcDate } from "../domain/habits.js";
import {
  addDaysIso,
  computeAutoGroceryList,
  getMondayOfWeekIso,
  type PlannedIngredientNeed,
} from "../domain/mealPlanner.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format");
const uuidSchema = z.string().uuid();

const createEntrySchema = z
  .object({
    planDate: isoDateSchema,
    mealType: z.enum(["BREAKFAST", "LUNCH", "DINNER", "MORNING_SNACK", "EVENING_SNACK", "OTHER"]),
    foodId: z.string().uuid().nullable().optional(),
    recipeId: z.string().uuid().nullable().optional(),
    quantity: z.number().positive().max(50).default(1),
    unitLabel: z.string().trim().min(1).max(60).default("1 serving"),
    notes: z.string().trim().max(240).nullable().optional(),
  })
  .refine((v) => Boolean(v.foodId || v.recipeId), {
    message: "Select a food or a saved recipe",
  });

const updateEntrySchema = z.object({
  status: z.enum(["PLANNED", "LOGGED", "SKIPPED"]).optional(),
  quantity: z.number().positive().max(50).optional(),
  unitLabel: z.string().trim().min(1).max(60).optional(),
  notes: z.string().trim().max(240).nullable().optional(),
});

const copyWeekSchema = z.object({
  sourceWeekStart: isoDateSchema,
  targetWeekStart: isoDateSchema,
});

const generateGroceriesSchema = z.object({
  weekStart: isoDateSchema,
  mode: z.enum(["preview", "confirm"]).default("preview"),
});

export function createMealPlansRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  // GET /api/meal-plans?weekStart=YYYY-MM-DD — List planned meals for 7-day week
  router.get("/meal-plans", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const rawWeek = typeof req.query["weekStart"] === "string" ? req.query["weekStart"] : undefined;

      const data = await withUserDb(
        userId,
        async (tx) => {
          const profile = await tx.userProfile.findUnique({
            where: { userId },
            select: { timezone: true },
          });
          const today = getLocalDateString(new Date(), profile?.timezone || DEFAULT_TIMEZONE);
          const weekStart = rawWeek && isoDateSchema.safeParse(rawWeek).success
            ? getMondayOfWeekIso(rawWeek)
            : getMondayOfWeekIso(today);
          const weekEnd = addDaysIso(weekStart, 6);

          const entries = await tx.mealPlanEntry.findMany({
            where: {
              userId,
              planDate: {
                gte: parseDateStringToUtcDate(weekStart),
                lte: parseDateStringToUtcDate(weekEnd),
              },
            },
            include: {
              food: { select: { id: true, name: true, category: true, basis: true } },
              recipe: { select: { id: true, name: true, servingLabel: true } },
            },
            orderBy: [{ planDate: "asc" }, { createdAt: "asc" }],
          });

          return {
            weekStart,
            weekEnd,
            entries: entries.map((e) => ({
              id: e.id,
              planDate: e.planDate.toISOString().slice(0, 10),
              mealType: e.mealType,
              foodId: e.foodId,
              foodName: e.food?.name ?? null,
              recipeId: e.recipeId,
              recipeName: e.recipe?.name ?? null,
              quantity: e.quantity,
              unitLabel: e.unitLabel,
              notes: e.notes,
              status: e.status,
            })),
          };
        },
        db
      );

      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/meal-plans — Add a planned food or recipe to a date/meal slot
  router.post("/meal-plans", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const parsed = createEntrySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid meal plan entry", parsed.error.flatten());
      }

      const userId = req.auth!.user.id;
      const body = parsed.data;
      const entry = await withUserDb(
        userId,
        async (tx) => {
          if (body.foodId) {
            const food = await tx.food.findFirst({
              where: {
                id: body.foodId,
                isActive: true,
                OR: [{ ownerUserId: null }, { ownerUserId: userId }],
              },
            });
            if (!food) throw new AppError(404, "NOT_FOUND", "Food not found");
          }
          if (body.recipeId) {
            const recipe = await tx.recipe.findFirst({
              where: { id: body.recipeId, userId },
            });
            if (!recipe) throw new AppError(404, "NOT_FOUND", "Recipe not found");
          }

          const created = await tx.mealPlanEntry.create({
            data: {
              userId,
              planDate: parseDateStringToUtcDate(body.planDate),
              mealType: body.mealType,
              foodId: body.foodId ?? null,
              recipeId: body.recipeId ?? null,
              quantity: body.quantity,
              unitLabel: body.unitLabel,
              notes: body.notes ?? null,
              status: "PLANNED",
            },
            include: {
              food: { select: { id: true, name: true } },
              recipe: { select: { id: true, name: true } },
            },
          });

          return {
            id: created.id,
            planDate: created.planDate.toISOString().slice(0, 10),
            mealType: created.mealType,
            foodId: created.foodId,
            foodName: created.food?.name ?? null,
            recipeId: created.recipeId,
            recipeName: created.recipe?.name ?? null,
            quantity: created.quantity,
            unitLabel: created.unitLabel,
            notes: created.notes,
            status: created.status,
          };
        },
        db
      );

      res.status(201).json({ entry });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/meal-plans/:id — Mark PLANNED / LOGGED / SKIPPED or edit quantity
  router.patch("/meal-plans/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid meal plan ID");

      const parsed = updateEntrySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid update payload", parsed.error.flatten());
      }

      const userId = req.auth!.user.id;
      const entry = await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.mealPlanEntry.findFirst({
            where: { id: id.data, userId },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Meal plan entry not found");
          return tx.mealPlanEntry.update({
            where: { id: existing.id },
            data: parsed.data,
          });
        },
        db
      );

      res.json({ entry });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/meal-plans/:id — Remove a planned meal entry
  router.delete("/meal-plans/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid meal plan ID");

      const userId = req.auth!.user.id;
      await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.mealPlanEntry.findFirst({
            where: { id: id.data, userId },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Meal plan entry not found");
          await tx.mealPlanEntry.delete({ where: { id: existing.id } });
        },
        db
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/meal-plans/copy-week — Copy planned meals from a previous week
  router.post("/meal-plans/copy-week", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const parsed = copyWeekSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid week dates", parsed.error.flatten());
      }

      const srcStart = getMondayOfWeekIso(parsed.data.sourceWeekStart);
      const srcEnd = addDaysIso(srcStart, 6);
      const tgtStart = getMondayOfWeekIso(parsed.data.targetWeekStart);
      if (srcStart === tgtStart) {
        throw new AppError(400, "VALIDATION_ERROR", "Source and target weeks must be different");
      }

      const userId = req.auth!.user.id;
      const copiedCount = await withUserDb(
        userId,
        async (tx) => {
          const srcEntries = await tx.mealPlanEntry.findMany({
            where: {
              userId,
              planDate: {
                gte: parseDateStringToUtcDate(srcStart),
                lte: parseDateStringToUtcDate(srcEnd),
              },
            },
          });

          const srcStartMs = parseDateStringToUtcDate(srcStart).getTime();
          let count = 0;
          for (const e of srcEntries) {
            const offsetDays = Math.round((e.planDate.getTime() - srcStartMs) / 86_400_000);
            const targetDateIso = addDaysIso(tgtStart, offsetDays);
            await tx.mealPlanEntry.create({
              data: {
                userId,
                planDate: parseDateStringToUtcDate(targetDateIso),
                mealType: e.mealType,
                foodId: e.foodId,
                recipeId: e.recipeId,
                quantity: e.quantity,
                unitLabel: e.unitLabel,
                notes: e.notes,
                status: "PLANNED",
              },
            });
            count += 1;
          }
          return count;
        },
        db
      );

      res.json({ ok: true, copiedCount, targetWeekStart: tgtStart });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/meal-plans/generate-groceries — Preview or create grocery items from week's plan minus pantry stock
  router.post("/meal-plans/generate-groceries", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const parsed = generateGroceriesSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid grocery generation request", parsed.error.flatten());
      }

      const weekStart = getMondayOfWeekIso(parsed.data.weekStart);
      const weekEnd = addDaysIso(weekStart, 6);
      const userId = req.auth!.user.id;

      const result = await withUserDb(
        userId,
        async (tx) => {
          const [entries, inventoryItems, ledgerEntries, expenses, pendingGroceries] =
            await Promise.all([
              tx.mealPlanEntry.findMany({
                where: {
                  userId,
                  status: "PLANNED",
                  planDate: {
                    gte: parseDateStringToUtcDate(weekStart),
                    lte: parseDateStringToUtcDate(weekEnd),
                  },
                },
                include: {
                  food: {
                    include: { servings: true },
                  },
                  recipe: {
                    include: {
                      ingredients: {
                        include: {
                          food: { include: { servings: true } },
                        },
                      },
                    },
                  },
                },
              }),
              tx.inventoryItem.findMany({
                where: { userId, isActive: true, deletedAt: null },
              }),
              tx.inventoryLedgerEntry.findMany({
                where: { userId },
                select: { inventoryItemId: true, quantityDelta: true },
              }),
              tx.expenseEntry.findMany({
                where: { userId, deletedAt: null },
                orderBy: { logDate: "desc" },
                take: 120,
                select: { itemName: true, amountInr: true, logDate: true },
              }),
              tx.groceryListItem.findMany({
                where: { userId, status: "PENDING" },
                select: { name: true },
              }),
            ]);

          const stockByItem = new Map<string, number>();
          for (const row of ledgerEntries) {
            stockByItem.set(
              row.inventoryItemId,
              (stockByItem.get(row.inventoryItemId) ?? 0) + row.quantityDelta
            );
          }

          const needs: PlannedIngredientNeed[] = [];
          for (const e of entries) {
            if (e.food) {
              const serving =
                e.food.servings.find((s) => s.label === e.unitLabel) ??
                e.food.servings.find((s) => s.isDefault) ??
                e.food.servings[0];
              const basisPerUnit = serving ? serving.amountInBasis : 100;
              needs.push({
                foodId: e.food.id,
                name: e.food.name,
                category: e.food.category,
                neededBasisAmount: basisPerUnit * e.quantity,
                basisUnit: e.food.basis === "ML" ? "ml" : "g",
              });
            } else if (e.recipe) {
              const scale = e.quantity / Math.max(0.25, e.recipe.servingsCount || 1);
              for (const ing of e.recipe.ingredients) {
                const f = ing.food;
                const serving =
                  f.servings.find((s) => s.label === ing.unitLabel) ??
                  f.servings.find((s) => s.isDefault) ??
                  f.servings[0];
                const basisPerUnit = serving ? serving.amountInBasis : 100;
                needs.push({
                  foodId: f.id,
                  name: f.name,
                  category: f.category,
                  neededBasisAmount: basisPerUnit * ing.quantity * scale,
                  basisUnit: f.basis === "ML" ? "ml" : "g",
                });
              }
            }
          }

          const generated = computeAutoGroceryList({
            needs,
            pantry: inventoryItems.map((item) => ({
              inventoryItemId: item.id,
              foodId: item.foodId,
              name: item.name,
              unit: item.unit,
              currentStock: Math.max(0, stockByItem.get(item.id) ?? 0),
              unitToBasisFactor: null,
            })),
            recentExpenses: expenses.map((ex) => ({
              itemName: ex.itemName,
              amountInr: ex.amountInr,
              logDate: ex.logDate.toISOString().slice(0, 10),
            })),
          });

          if (parsed.data.mode === "preview") {
            return {
              mode: "preview" as const,
              weekStart,
              weekEnd,
              items: generated.items,
              totalEstimatedCostInr: generated.totalEstimatedCostInr,
              createdCount: 0,
              skippedExistingCount: 0,
            };
          }

          const existingNames = new Set(
            pendingGroceries.map((g) => g.name.trim().toLowerCase())
          );
          let createdCount = 0;
          let skippedExistingCount = 0;

          for (const item of generated.items) {
            const norm = item.name.trim().toLowerCase();
            if (existingNames.has(norm)) {
              skippedExistingCount += 1;
              continue;
            }
            existingNames.add(norm);
            await tx.groceryListItem.create({
              data: {
                userId,
                inventoryItemId: item.inventoryItemId,
                foodId: item.foodId,
                name: item.name,
                category: item.category,
                quantity: item.toBuyQuantity,
                unit: item.unit,
                estimatedCostInr: item.estimatedCostInr,
                status: "PENDING",
                notes: `Auto-generated from weekly meal plan (${weekStart})`,
                clientRequestId: `mealplan-${weekStart}-${crypto.randomUUID()}`,
              },
            });
            createdCount += 1;
          }

          return {
            mode: "confirm" as const,
            weekStart,
            weekEnd,
            items: generated.items,
            totalEstimatedCostInr: generated.totalEstimatedCostInr,
            createdCount,
            skippedExistingCount,
          };
        },
        db
      );

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
