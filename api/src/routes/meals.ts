import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import {
  addDaysToDateString,
  getLocalDateString,
  parseDateStringToUtcDate,
  validateEditableDate,
  validateViewDate,
} from "../domain/habits.js";
import {
  computeMealItemSnapshot,
  computeProteinGap,
  suggestHabitCredits,
  type MealItemInput,
} from "../domain/meals.js";
import { sumNutrients as sumNutrientsFromFoods } from "../domain/foods.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import {
  deductInventoryForMealItems,
  reverseInventoryForMealItems,
} from "../lib/inventoryDeduction.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const MEAL_TYPES = [
  "BREAKFAST",
  "LUNCH",
  "DINNER",
  "MORNING_SNACK",
  "EVENING_SNACK",
  "OTHER",
] as const;

const mealTypeSchema = z.enum(MEAL_TYPES);
const uuidSchema = z.string().uuid("Invalid ID");

const mealItemInputSchema = z.object({
  foodId: z.string().uuid("Invalid food ID"),
  quantity: z.number().positive("Quantity must be positive").max(10000),
  unit: z.string().trim().min(1).max(60),
});

const createMealSchema = z.object({
  mealType: mealTypeSchema,
  loggedAt: z.string().datetime({ offset: true }).optional(),
  date: z.string().optional(),
  satisfaction: z.number().int().min(1).max(5).nullable().optional(),
  fullness: z.number().int().min(1).max(5).nullable().optional(),
  appetite: z.number().int().min(1).max(5).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  source: z.enum(["MANUAL", "TEMPLATE", "AI_CONFIRMED"]).default("MANUAL"),
  clientRequestId: z.string().trim().min(1).max(100),
  items: z.array(mealItemInputSchema).min(1, "At least one food item is required").max(30),
  confirmedHabitKeys: z.array(z.string().trim().min(1).max(60)).default([]),
});

const updateMealSchema = z.object({
  satisfaction: z.number().int().min(1).max(5).nullable().optional(),
  fullness: z.number().int().min(1).max(5).nullable().optional(),
  appetite: z.number().int().min(1).max(5).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  items: z.array(mealItemInputSchema).min(1).max(30).optional(),
  confirmedHabitKeys: z.array(z.string().trim().min(1).max(60)).optional(),
});

const createTemplateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  mealType: mealTypeSchema,
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  items: z.array(mealItemInputSchema).min(1).max(30),
});

const updateTemplateSchema = createTemplateSchema.partial();

const listMealsQuerySchema = z.object({
  date: z.string().optional(),
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

async function getUserTimezone(db: PrismaClient, userId: string): Promise<string> {
  const profile = await withUserDb(
    userId,
    (tx) =>
      tx.userProfile.findUnique({
        where: { userId },
        select: { timezone: true },
      }),
    db
  );
  return profile?.timezone ?? "Asia/Kolkata";
}

/** Shape returned to the client for a single meal. */
function formatMeal(meal: {
  id: string;
  mealType: string;
  loggedAt: Date;
  logDate: Date;
  satisfaction: number | null;
  fullness: number | null;
  appetite: number | null;
  notes: string | null;
  source: string;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  items: Array<{
    id: string;
    foodId: string;
    quantity: number;
    unit: string;
    amountInBasis: number;
    nutrients: unknown;
    unknownKeys: string[];
    food: { name: string; category: string; requiresCooking: boolean; basis: string };
  }>;
}) {
  const nutrientMaps = meal.items.map(
    (i) => (i.nutrients as Record<string, number | null>) ?? {}
  );
  const perMealSum = sumNutrientsFromFoods(nutrientMaps);

  return {
    id: meal.id,
    mealType: meal.mealType,
    loggedAt: meal.loggedAt.toISOString(),
    logDate: toIsoDate(meal.logDate),
    satisfaction: meal.satisfaction,
    fullness: meal.fullness,
    appetite: meal.appetite,
    notes: meal.notes,
    source: meal.source,
    createdAt: meal.createdAt.toISOString(),
    updatedAt: meal.updatedAt.toISOString(),
    items: meal.items.map((item) => ({
      id: item.id,
      foodId: item.foodId,
      foodName: item.food.name,
      foodCategory: item.food.category,
      requiresCooking: item.food.requiresCooking,
      quantity: item.quantity,
      unit: item.unit,
      amountInBasis: item.amountInBasis,
      basisUnit: item.food.basis,
      nutrients: item.nutrients,
      unknownKeys: item.unknownKeys,
    })),
    mealTotals: {
      totals: perMealSum.totals,
      missingCounts: perMealSum.missingCounts,
      hasApproximations: Object.values(perMealSum.missingCounts).some((c) => c > 0),
    },
  };
}

/** Full include for fetching a meal with its items and food details. */
const MEAL_INCLUDE = {
  items: {
    include: {
      food: {
        select: {
          name: true,
          category: true,
          requiresCooking: true,
          basis: true,
        },
      },
    },
    orderBy: { createdAt: "asc" as const },
  },
} as const;

// ─── Router factory ───────────────────────────────────────────────────────────

export function createMealsRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  // ── GET /api/meals?date=YYYY-MM-DD ──────────────────────────────────────────
  router.get("/meals", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const tz = await getUserTimezone(db, userId);
      const today = getLocalDateString(new Date(), tz);

      const query = listMealsQuerySchema.safeParse(req.query);
      if (!query.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid query", query.error.flatten());

      const viewResult = validateViewDate(query.data.date, today);
      if (!viewResult.ok) throw new AppError(400, viewResult.code, viewResult.message);

      const targetDate = viewResult.date;
      const isEditable = validateEditableDate(targetDate, today).ok;

      const meals = await withUserDb(userId, (tx) =>
        tx.meal.findMany({
          where: {
            userId,
            logDate: new Date(`${targetDate}T00:00:00.000Z`),
            deletedAt: null,
          },
          include: MEAL_INCLUDE,
          orderBy: { loggedAt: "asc" },
        })
      , db);

      // Day totals
      const allItemNutrients = meals.flatMap((m) =>
        m.items.map((i) => (i.nutrients as Record<string, number | null>) ?? {})
      );
      const daySum = sumNutrientsFromFoods(allItemNutrients);

      // Targets for day summary & protein gap
      const targets = await withUserDb(userId, (tx) =>
        tx.nutritionTarget.findMany({
          where: { userId, key: { in: ["KCAL", "PROTEIN_G", "FIBRE_G"] } },
          orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
        })
      , db);
      const latestTarget = (k: string) => targets.find((t) => t.key === k)?.value ?? null;
      const proteinTarget = latestTarget("PROTEIN_G");
      const kcalTarget = latestTarget("KCAL");
      const fibreTarget = latestTarget("FIBRE_G");
      const currentProteinG = (daySum.totals["protein"] ?? 0) as number;

      let proteinGap = null;
      if (proteinTarget !== null) {
        // Fetch protein foods and user dietary prefs for rule-based gap suggestions
        const { proteinFoods, profile } = await withUserDb(
          userId,
          async (tx) => {
            const [foods, prof] = await Promise.all([
              tx.food.findMany({
                where: { category: { in: ["PROTEIN", "PULSE", "DAIRY"] }, isActive: true },
                include: { nutrients: { where: { nutrientKey: "protein" } } },
                take: 40,
              }),
              tx.userProfile.findUnique({
                where: { userId },
                select: { dietType: true, foodsAvoided: true },
              }),
            ]);
            return { proteinFoods: foods, profile: prof };
          },
          db
        );

        const candidates = proteinFoods.map((f) => ({
          name: f.name,
          category: f.category,
          proteinPer100g: f.nutrients[0]?.amountPer100 ?? null,
        }));
        proteinGap = computeProteinGap(currentProteinG, proteinTarget, candidates, {
          dietType: profile?.dietType ?? null,
          foodsAvoided: profile?.foodsAvoided ?? [],
        });
      }

      res.json({
        date: targetDate,
        isEditable,
        meals: meals.map(formatMeal),
        dayTotals: {
          totals: daySum.totals,
          missingCounts: daySum.missingCounts,
          hasApproximations: Object.values(daySum.missingCounts).some((c) => c > 0),
          itemCount: daySum.itemCount,
        },
        targets: {
          kcal: kcalTarget,
          proteinG: proteinTarget,
          fibreG: fibreTarget,
        },
        proteinTarget,
        proteinGap,
      });
    } catch (err) {
      next(err);
    }
  });

  // ── GET /api/meals/recent-by-type?mealType=BREAKFAST&beforeDate=YYYY-MM-DD ─
  router.get("/meals/recent-by-type", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const parsedType = mealTypeSchema.safeParse(req.query.mealType);
      if (!parsedType.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Valid mealType query param is required");
      }
      const beforeDateStr =
        typeof req.query.beforeDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.beforeDate)
          ? req.query.beforeDate
          : null;

      const meals = await withUserDb(
        userId,
        (tx) =>
          tx.meal.findMany({
            where: {
              userId,
              deletedAt: null,
              mealType: parsedType.data,
              ...(beforeDateStr ? { logDate: { lt: parseDateStringToUtcDate(beforeDateStr) } } : {}),
            },
            include: {
              items: {
                include: {
                  food: {
                    select: { name: true, category: true, requiresCooking: true, basis: true },
                  },
                },
              },
            },
            orderBy: [{ logDate: "desc" }, { loggedAt: "desc" }],
            take: 6,
          }),
        db
      );

      const seen = new Set<string>();
      const uniqueMeals: ReturnType<typeof formatMeal>[] = [];
      for (const m of meals) {
        if (m.items.length === 0) continue;
        const fp = m.items
          .map((it) => `${it.foodId}:${it.quantity}:${it.unit}`)
          .sort()
          .join("|");
        if (seen.has(fp)) continue;
        seen.add(fp);
        uniqueMeals.push(formatMeal(m));
        if (uniqueMeals.length >= 3) break;
      }

      res.json({ meals: uniqueMeals });
    } catch (err) {
      next(err);
    }
  });

  // ── POST /api/meals ──────────────────────────────────────────────────────────
  router.post("/meals", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const tz = await getUserTimezone(db, userId);
      const today = getLocalDateString(new Date(), tz);

      const body = createMealSchema.safeParse(req.body);
      if (!body.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid request body", body.error.flatten());

      const { mealType, satisfaction, fullness, appetite, notes, clientRequestId, items, confirmedHabitKeys } = body.data;

      // Determine loggedAt and logDate
      const loggedAt = body.data.loggedAt ? new Date(body.data.loggedAt) : new Date();
      const rawDate = body.data.date;
      const logDateStr = rawDate ?? getLocalDateString(loggedAt, tz);

      const editResult = validateEditableDate(logDateStr, today);
      if (!editResult.ok) throw new AppError(400, editResult.code, editResult.message);

      // Idempotency check
      const existing = await withUserDb(userId, (tx) =>
        tx.meal.findFirst({
          where: { userId, clientRequestId },
          include: MEAL_INCLUDE,
        })
      , db);

      if (existing) {
        if (!existing.deletedAt) {
          return res.json({ meal: formatMeal(existing), idempotentReplay: true });
        }
        throw new AppError(409, "IDEMPOTENT_DELETED", "This request ID belongs to a previously deleted meal");
      }

      // Fetch all requested foods in one query
      const foodIds = [...new Set(items.map((i) => i.foodId))];
      const foods = await withUserDb(userId, (tx) =>
        tx.food.findMany({
          where: { id: { in: foodIds }, isActive: true },
          include: {
            nutrients: { select: { nutrientKey: true, amountPer100: true } },
            servings: { select: { id: true, label: true, amountInBasis: true, isDefault: true } },
          },
        })
      , db);

      const foodMap = new Map(foods.map((f) => [f.id, f]));
      for (const item of items) {
        if (!foodMap.has(item.foodId)) {
          throw new AppError(422, "FOOD_NOT_FOUND", `Food ${item.foodId} not found or not accessible`);
        }
      }

      // Compute snapshots
      const allNutrientKeys = [...new Set(foods.flatMap((f) => f.nutrients.map((n) => n.nutrientKey)))];

      const itemSnapshots = items.map((item) => {
        const food = foodMap.get(item.foodId)!;
        const snapshot = computeMealItemSnapshot(
          { basis: food.basis, servings: food.servings, nutrients: food.nutrients },
          item.quantity,
          item.unit,
          allNutrientKeys
        );
        return { ...item, ...snapshot, food };
      });

      // Create meal + items in a transaction
      const meal = await withUserDb(userId, async (tx) => {
        const created = await tx.meal.create({
          data: {
            userId,
            mealType,
            loggedAt,
            logDate: new Date(`${logDateStr}T00:00:00.000Z`),
            satisfaction: satisfaction ?? null,
            fullness: fullness ?? null,
            appetite: appetite ?? null,
            notes: notes ?? null,
            source: body.data.source,
            clientRequestId,
            items: {
              create: itemSnapshots.map((s) => ({
                foodId: s.foodId,
                quantity: s.quantity,
                unit: s.unit,
                amountInBasis: s.basisAmount,
                nutrients: s.nutrients as object,
                unknownKeys: s.unknownKeys,
              })),
            },
          },
          include: MEAL_INCLUDE,
        });

        await deductInventoryForMealItems(
          tx,
          userId,
          created.items.map((it) => ({
            id: it.id,
            foodId: it.foodId,
            amountInBasis: it.amountInBasis,
            basisUnit: it.food.basis,
          })),
          logDateStr
        );

        // Confirm habit credits if requested
        if (confirmedHabitKeys.length > 0) {
          const habitDefs = await tx.habitDefinition.findMany({
            where: { userId, key: { in: confirmedHabitKeys }, isActive: true },
          });
          const habitMap = new Map(habitDefs.map((h) => [h.key, h]));

          for (const key of confirmedHabitKeys) {
            if (!habitMap.has(key)) continue;
            const habitClientId = `meal:${created.id}:habit:${key}`;
            // Check no duplicate for today (same key+date)
            const existingLog = await tx.habitLog.findFirst({
              where: { userId, habitKey: key, logDate: new Date(`${logDateStr}T00:00:00.000Z`), mealId: created.id },
            });
            if (!existingLog) {
              await tx.habitLog.create({
                data: {
                  userId,
                  habitKey: key,
                  logDate: new Date(`${logDateStr}T00:00:00.000Z`),
                  quantity: 1,
                  source: "MEAL",
                  sourceRecordId: created.id,
                  clientRequestId: habitClientId,
                  mealId: created.id,
                },
              });
            }
          }
        }

        return created;
      }, db);

      // Build habit credit suggestions
      const habitDefs = await withUserDb(userId, (tx) =>
        tx.habitDefinition.findMany({ where: { userId, isActive: true } })
      , db);

      const todayLogs = await withUserDb(userId, (tx) =>
        tx.habitLog.findMany({
          where: { userId, logDate: new Date(`${logDateStr}T00:00:00.000Z`) },
        })
      , db);

      const existingQtyMap: Record<string, number> = {};
      for (const log of todayLogs) {
        existingQtyMap[log.habitKey] = (existingQtyMap[log.habitKey] ?? 0) + log.quantity;
      }

      const mealItemsForCredit: MealItemInput[] = itemSnapshots.map((s) => ({
        foodId: s.foodId,
        category: s.food.category,
        amountInBasis: s.basisAmount,
        nameHint: s.food.name,
      }));

      const habitCredits = suggestHabitCredits(mealItemsForCredit, existingQtyMap, habitDefs);

      return res.status(201).json({ meal: formatMeal(meal), habitCredits });
    } catch (err) {
      next(err);
    }
  });

  // ── PUT /api/meals/:id ───────────────────────────────────────────────────────
  router.put("/meals/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const tz = await getUserTimezone(db, userId);
      const today = getLocalDateString(new Date(), tz);

      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid meal ID");

      const body = updateMealSchema.safeParse(req.body);
      if (!body.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid request body", body.error.flatten());

      const existing = await withUserDb(userId, (tx) =>
        tx.meal.findFirst({
          where: { id: id.data, userId, deletedAt: null },
          include: MEAL_INCLUDE,
        })
      , db);
      if (!existing) throw new AppError(404, "NOT_FOUND", "Meal not found");

      const logDateStr = toIsoDate(existing.logDate);
      const editResult = validateEditableDate(logDateStr, today);
      if (!editResult.ok) throw new AppError(400, editResult.code, editResult.message);

      const { items: newItems, confirmedHabitKeys, ...scoreUpdates } = body.data;

      const updated = await withUserDb(userId, async (tx) => {
        // If items changed: reverse old inventory deductions, delete old, recompute, recreate
        if (newItems !== undefined) {
          await reverseInventoryForMealItems(
            tx,
            userId,
            existing.items.map((it) => it.id),
            logDateStr
          );
          await tx.mealItem.deleteMany({ where: { mealId: id.data } });

          // Remove habit logs linked to this meal
          await tx.habitLog.deleteMany({ where: { mealId: id.data } });

          const foodIds = [...new Set(newItems.map((i) => i.foodId))];
          const foods = await tx.food.findMany({
            where: { id: { in: foodIds }, isActive: true },
            include: {
              nutrients: { select: { nutrientKey: true, amountPer100: true } },
              servings: { select: { id: true, label: true, amountInBasis: true, isDefault: true } },
            },
          });
          const foodMap = new Map(foods.map((f) => [f.id, f]));
          for (const item of newItems) {
            if (!foodMap.has(item.foodId)) {
              throw new AppError(422, "FOOD_NOT_FOUND", `Food ${item.foodId} not found`);
            }
          }

          const allKeys = [...new Set(foods.flatMap((f) => f.nutrients.map((n) => n.nutrientKey)))];
          for (const item of newItems) {
            const food = foodMap.get(item.foodId)!;
            const snapshot = computeMealItemSnapshot(
              { basis: food.basis, servings: food.servings, nutrients: food.nutrients },
              item.quantity,
              item.unit,
              allKeys
            );
            const createdItem = await tx.mealItem.create({
              data: {
                mealId: id.data,
                foodId: item.foodId,
                quantity: item.quantity,
                unit: item.unit,
                amountInBasis: snapshot.basisAmount,
                nutrients: snapshot.nutrients as object,
                unknownKeys: snapshot.unknownKeys,
              },
            });
            await deductInventoryForMealItems(
              tx,
              userId,
              [
                {
                  id: createdItem.id,
                  foodId: item.foodId,
                  amountInBasis: snapshot.basisAmount,
                  basisUnit: food.basis,
                },
              ],
              logDateStr
            );
          }

          // Re-create confirmed habit credits if provided with new items (avoid swallowed errors inside PG tx)
          if (confirmedHabitKeys && confirmedHabitKeys.length > 0) {
            const habitDefs = await tx.habitDefinition.findMany({
              where: { userId, key: { in: confirmedHabitKeys }, isActive: true },
            });
            for (const h of habitDefs) {
              const clientId = `meal:${id.data}:habit:${h.key}:edit`;
              const alreadyExists = await tx.habitLog.findFirst({
                where: {
                  userId,
                  OR: [
                    { clientRequestId: clientId },
                    { habitKey: h.key, logDate: existing.logDate, mealId: id.data },
                  ],
                },
              });
              if (!alreadyExists) {
                await tx.habitLog.create({
                  data: {
                    userId,
                    habitKey: h.key,
                    logDate: existing.logDate,
                    quantity: 1,
                    source: "MEAL",
                    sourceRecordId: id.data,
                    clientRequestId: clientId,
                    mealId: id.data,
                  },
                });
              }
            }
          }
        } else if (confirmedHabitKeys && confirmedHabitKeys.length > 0) {
          // Confirm habit credits after initial meal save (avoid swallowed errors inside PG tx)
          const habitDefs = await tx.habitDefinition.findMany({
            where: { userId, key: { in: confirmedHabitKeys }, isActive: true },
          });
          for (const h of habitDefs) {
            const clientId = `meal:${id.data}:habit:${h.key}`;
            const alreadyLinked = await tx.habitLog.findFirst({
              where: {
                userId,
                OR: [
                  { clientRequestId: clientId },
                  { habitKey: h.key, logDate: existing.logDate, mealId: id.data },
                ],
              },
            });
            if (!alreadyLinked) {
              await tx.habitLog.create({
                data: {
                  userId,
                  habitKey: h.key,
                  logDate: existing.logDate,
                  quantity: 1,
                  source: "MEAL",
                  sourceRecordId: id.data,
                  clientRequestId: clientId,
                  mealId: id.data,
                },
              });
            }
          }
        }

        return tx.meal.update({
          where: { id: id.data },
          data: {
            satisfaction: scoreUpdates.satisfaction !== undefined ? (scoreUpdates.satisfaction ?? null) : undefined,
            fullness: scoreUpdates.fullness !== undefined ? (scoreUpdates.fullness ?? null) : undefined,
            appetite: scoreUpdates.appetite !== undefined ? (scoreUpdates.appetite ?? null) : undefined,
            notes: scoreUpdates.notes !== undefined ? (scoreUpdates.notes ?? null) : undefined,
          },
          include: MEAL_INCLUDE,
        });
      }, db);

      return res.json({ meal: formatMeal(updated) });
    } catch (err) {
      next(err);
    }
  });

  // ── DELETE /api/meals/:id ────────────────────────────────────────────────────
  router.delete("/meals/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const tz = await getUserTimezone(db, userId);
      const today = getLocalDateString(new Date(), tz);

      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid meal ID");

      const existing = await withUserDb(userId, (tx) =>
        tx.meal.findFirst({
          where: { id: id.data, userId, deletedAt: null },
          include: { items: { select: { id: true } } },
        })
      , db);
      if (!existing) throw new AppError(404, "NOT_FOUND", "Meal not found");

      const logDateStr = toIsoDate(existing.logDate);
      const editResult = validateEditableDate(logDateStr, today);
      if (!editResult.ok) throw new AppError(400, editResult.code, editResult.message);

      await withUserDb(userId, async (tx) => {
        await reverseInventoryForMealItems(
          tx,
          userId,
          existing.items.map((it) => it.id),
          logDateStr
        );
        // Remove linked habit logs
        await tx.habitLog.deleteMany({ where: { mealId: id.data } });
        // Soft delete
        await tx.meal.update({
          where: { id: id.data },
          data: { deletedAt: new Date() },
        });
      }, db);

      return res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ── GET /api/meal-templates ──────────────────────────────────────────────────
  router.get("/meal-templates", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const templates = await withUserDb(userId, (tx) =>
        tx.mealTemplate.findMany({
          where: { userId },
          include: {
            items: {
              include: { food: { select: { name: true, category: true, basis: true } } },
              orderBy: { id: "asc" },
            },
          },
          orderBy: { name: "asc" },
        })
      , db);

      return res.json({ templates });
    } catch (err) {
      next(err);
    }
  });

  // ── POST /api/meal-templates ─────────────────────────────────────────────────
  router.post("/meal-templates", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createTemplateSchema.safeParse(req.body);
      if (!body.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid request body", body.error.flatten());

      const { name, mealType, weekdays, items } = body.data;

      const foodIds = [...new Set(items.map((i) => i.foodId))];
      const foods = await withUserDb(userId, (tx) =>
        tx.food.findMany({ where: { id: { in: foodIds }, isActive: true } })
      , db);
      const foodSet = new Set(foods.map((f) => f.id));
      for (const item of items) {
        if (!foodSet.has(item.foodId)) throw new AppError(422, "FOOD_NOT_FOUND", `Food ${item.foodId} not found`);
      }

      const template = await withUserDb(userId, (tx) =>
        tx.mealTemplate.create({
          data: {
            userId,
            name,
            mealType,
            weekdays,
            items: { create: items.map((i) => ({ foodId: i.foodId, quantity: i.quantity, unit: i.unit })) },
          },
          include: {
            items: { include: { food: { select: { name: true, category: true, basis: true } } } },
          },
        })
      , db);

      return res.status(201).json({ template });
    } catch (err) {
      next(err);
    }
  });

  // ── PUT /api/meal-templates/:id ──────────────────────────────────────────────
  router.put("/meal-templates/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid template ID");

      const body = updateTemplateSchema.safeParse(req.body);
      if (!body.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid request body", body.error.flatten());

      const existing = await withUserDb(userId, (tx) =>
        tx.mealTemplate.findFirst({ where: { id: id.data, userId } })
      , db);
      if (!existing) throw new AppError(404, "NOT_FOUND", "Template not found");

      const template = await withUserDb(userId, async (tx) => {
        if (body.data.items !== undefined) {
          await tx.mealTemplateItem.deleteMany({ where: { templateId: id.data } });
          const foodIds = [...new Set(body.data.items.map((i) => i.foodId))];
          const foods = await tx.food.findMany({ where: { id: { in: foodIds }, isActive: true } });
          const foodSet = new Set(foods.map((f) => f.id));
          for (const item of body.data.items) {
            if (!foodSet.has(item.foodId)) throw new AppError(422, "FOOD_NOT_FOUND", `Food ${item.foodId} not found`);
          }
          await tx.mealTemplateItem.createMany({
            data: body.data.items.map((i) => ({ templateId: id.data, foodId: i.foodId, quantity: i.quantity, unit: i.unit })),
          });
        }

        return tx.mealTemplate.update({
          where: { id: id.data },
          data: {
            name: body.data.name,
            mealType: body.data.mealType,
            weekdays: body.data.weekdays,
          },
          include: {
            items: { include: { food: { select: { name: true, category: true, basis: true } } } },
          },
        });
      }, db);

      return res.json({ template });
    } catch (err) {
      next(err);
    }
  });

  // ── DELETE /api/meal-templates/:id ──────────────────────────────────────────
  router.delete("/meal-templates/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid template ID");

      const existing = await withUserDb(userId, (tx) =>
        tx.mealTemplate.findFirst({ where: { id: id.data, userId } })
      , db);
      if (!existing) throw new AppError(404, "NOT_FOUND", "Template not found");

      await withUserDb(userId, (tx) =>
        tx.mealTemplate.delete({ where: { id: id.data } })
      , db);

      return res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ── POST /api/meals/from-template/:id — returns a draft, does not save ───────
  router.post("/meals/from-template/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid template ID");

      const template = await withUserDb(userId, (tx) =>
        tx.mealTemplate.findFirst({
          where: { id: id.data, userId },
          include: {
            items: {
              include: {
                food: {
                  select: { name: true, category: true, basis: true, requiresCooking: true },
                },
              },
            },
          },
        })
      , db);
      if (!template) throw new AppError(404, "NOT_FOUND", "Template not found");

      return res.json({
        draft: {
          mealType: template.mealType,
          templateId: template.id,
          templateName: template.name,
          source: "TEMPLATE",
          items: template.items.map((i) => ({
            foodId: i.foodId,
            foodName: i.food.name,
            foodCategory: i.food.category,
            requiresCooking: i.food.requiresCooking,
            quantity: i.quantity,
            unit: i.unit,
            basisUnit: i.food.basis,
          })),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // ── GET /api/meals/insights?days=7 ───────────────────────────────────────────
  router.get("/meals/insights", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const rawDays = Number(req.query["days"] ?? 7);
      const days = Number.isFinite(rawDays)
        ? Math.max(1, Math.min(90, Math.round(rawDays)))
        : 7;
      const tz = await getUserTimezone(db, userId);
      const today = getLocalDateString(new Date(), tz);
      const startDate = addDaysToDateString(today, -(days - 1));

      const [meals, proteinTargets] = await withUserDb(userId, async (tx) => {
        const m = await tx.meal.findMany({
          where: {
            userId,
            deletedAt: null,
            logDate: {
              gte: new Date(`${startDate}T00:00:00.000Z`),
              lte: new Date(`${today}T00:00:00.000Z`),
            },
          },
          include: MEAL_INCLUDE,
          orderBy: { loggedAt: "asc" },
        });
        const pt = await tx.nutritionTarget.findMany({
          where: { userId, key: "PROTEIN_G" },
          orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
          take: 1,
        });
        return [m, pt] as const;
      }, db);

      const proteinTarget = proteinTargets[0]?.value ?? null;

      // Build N-day protein series
      const dayProteinMap = new Map<string, number>();
      for (let i = 0; i < days; i++) {
        dayProteinMap.set(addDaysToDateString(startDate, i), 0);
      }

      // Satisfaction and fullness by mealType (kept strictly separate)
      const byType = new Map<
        string,
        { satSum: number; satCount: number; fullSum: number; fullCount: number; mealCount: number }
      >();

      for (const meal of meals) {
        const dateKey = toIsoDate(meal.logDate);
        const mealNutrients = meal.items.map(
          (i) => (i.nutrients as Record<string, number | null>) ?? {}
        );
        const mealSum = sumNutrientsFromFoods(mealNutrients);
        const mealProtein = (mealSum.totals["protein"] ?? 0) as number;
        dayProteinMap.set(dateKey, Number(((dayProteinMap.get(dateKey) ?? 0) + mealProtein).toFixed(1)));

        const entry = byType.get(meal.mealType) ?? {
          satSum: 0,
          satCount: 0,
          fullSum: 0,
          fullCount: 0,
          mealCount: 0,
        };
        entry.mealCount += 1;
        if (meal.satisfaction !== null) {
          entry.satSum += meal.satisfaction;
          entry.satCount += 1;
        }
        if (meal.fullness !== null) {
          entry.fullSum += meal.fullness;
          entry.fullCount += 1;
        }
        byType.set(meal.mealType, entry);
      }

      const dailyProtein = Array.from(dayProteinMap.entries()).map(([date, proteinG]) => ({
        date,
        proteinG,
        targetProteinG: proteinTarget,
      }));

      const ratingsByMealType = MEAL_TYPES.filter((t) => byType.has(t)).map((mealType) => {
        const entry = byType.get(mealType)!;
        return {
          mealType,
          avgSatisfaction:
            entry.satCount > 0 ? Number((entry.satSum / entry.satCount).toFixed(2)) : null,
          avgFullness:
            entry.fullCount > 0 ? Number((entry.fullSum / entry.fullCount).toFixed(2)) : null,
          mealCount: entry.mealCount,
        };
      });

      return res.json({
        startDate,
        endDate: today,
        proteinTarget,
        dailyProtein,
        ratingsByMealType,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
