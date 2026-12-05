import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { withUserDb } from "../db.js";
import { buildEatNextRecommendations } from "../domain/eatNext.js";
import { computeNutrients } from "../domain/foods.js";
import {
  DEFAULT_TIMEZONE,
  getLocalDateString,
  parseDateStringToUtcDate,
  validateViewDate,
} from "../domain/habits.js";
import {
  classifyStockAlerts,
  computeCurrentStock,
  extractActiveExpiryDates,
} from "../domain/inventory.js";
import { computeDayNutritionSummary } from "../domain/meals.js";
import { resolveCycleWeekAndDay } from "../domain/messMenu.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function createEatNextRouter(deps: { db: PrismaClient }): Router {
  const { db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);

  router.get("/eat-next", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const requestedDate = typeof req.query.date === "string" ? req.query.date : undefined;

      const payload = await withUserDb(
        userId,
        async (tx) => {
          const profile = await tx.userProfile.findUnique({
            where: { userId },
            select: {
              timezone: true,
              dietType: true,
              allergies: true,
              foodsAvoided: true,
              livesInHostelOrPg: true,
              hasFridge: true,
              hasKettleOrCooking: true,
              specialisedNeedsFlag: true,
              monthlyFoodBudgetInr: true,
            },
          });

          const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;
          const today = getLocalDateString(new Date(), timezone);
          const validated = validateViewDate(requestedDate, today);
          if (!validated.ok) {
            throw new AppError(400, validated.code, validated.message);
          }
          const date = validated.date;
          const dateObj = parseDateStringToUtcDate(date);
          const monthStart = parseDateStringToUtcDate(`${date.slice(0, 7)}-01`);

          const [meals, targets, foods, favorites, inventoryItems, expenses, activeMenu] =
            await Promise.all([
              tx.meal.findMany({
                where: { userId, logDate: dateObj, deletedAt: null },
                include: { items: { select: { nutrients: true } } },
              }),
              tx.nutritionTarget.findMany({
                where: { userId, key: { in: ["KCAL", "PROTEIN_G", "FIBRE_G"] } },
                orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
              }),
              tx.food.findMany({
                where: { isActive: true },
                include: { servings: true, nutrients: true },
                take: 100,
              }),
              typeof tx.userFavoriteFood?.findMany === "function"
                ? tx.userFavoriteFood.findMany({
                    where: { userId },
                    select: { foodId: true },
                  })
                : Promise.resolve([]),
              tx.inventoryItem.findMany({
                where: { userId, isActive: true, deletedAt: null },
                include: {
                  ledgerEntries: {
                    select: {
                      entryType: true,
                      quantityDelta: true,
                      logDate: true,
                      occurredAt: true,
                      expiryDate: true,
                    },
                  },
                },
              }),
              tx.expenseEntry.findMany({
                where: { userId, deletedAt: null, logDate: { gte: monthStart, lte: dateObj } },
                select: { amountInr: true },
              }),
              typeof tx.messMenu?.findFirst === "function"
                ? tx.messMenu.findFirst({
                    where: { userId, isActive: true },
                    include: {
                      slots: {
                        include: {
                          items: {
                            orderBy: { sortOrder: "asc" },
                            include: {
                              food: { include: { servings: true, nutrients: true } },
                            },
                          },
                        },
                      },
                    },
                  })
                : Promise.resolve(null),
            ]);

          const dayEnd = new Date(`${date}T23:59:59.999Z`);
          const resolveTarget = (key: string) =>
            targets.find((t) => t.key === key && t.effectiveFrom <= dayEnd)?.value ??
            targets.find((t) => t.key === key)?.value ??
            null;

          const allItemNutrients = meals.flatMap((m) =>
            m.items.map((it) => (it.nutrients as Record<string, number | null>) ?? {})
          );
          const dayTotals = computeDayNutritionSummary(allItemNutrients);

          const proteinTarget = resolveTarget("PROTEIN_G") ?? 0;
          const kcalTarget = resolveTarget("KCAL") ?? 0;
          const fibreTarget = resolveTarget("FIBRE_G") ?? 0;

          const gaps = {
            proteinRemainingG: Math.max(0, proteinTarget - Number(dayTotals.totals.protein ?? 0)),
            kcalRemaining: Math.max(0, kcalTarget - Number(dayTotals.totals.kcal ?? 0)),
            fibreRemainingG: Math.max(0, fibreTarget - Number(dayTotals.totals.fibre ?? 0)),
          };

          const favIds = new Set(favorites.map((f) => f.foodId));
          const mappedFoods = foods.map((f) => {
            const def = f.servings.find((s) => s.isDefault) ?? f.servings[0] ?? null;
            return {
              id: f.id,
              name: f.name,
              category: f.category,
              dietType: f.dietType,
              basis: f.basis,
              requiresCooking: f.requiresCooking,
              prepType: f.prepType ?? null,
              kcalPer100: f.nutrients.find((n) => n.nutrientKey === "kcal")?.amountPer100 ?? null,
              proteinPer100:
                f.nutrients.find((n) => n.nutrientKey === "protein")?.amountPer100 ?? null,
              fibrePer100: f.nutrients.find((n) => n.nutrientKey === "fibre")?.amountPer100 ?? null,
              defaultServingLabel: def?.label ?? null,
              defaultServingBasisAmount: def?.amountInBasis ?? null,
              isFavorite: favIds.has(f.id),
            };
          });

          const mappedPantry = inventoryItems.map((inv) => {
            const stockBalance = computeCurrentStock(
              inv.ledgerEntries.map((e) => ({ quantityDelta: e.quantityDelta }))
            );
            const activeExpiries = extractActiveExpiryDates(
              inv.ledgerEntries.map((e) => ({
                entryType: e.entryType,
                quantityDelta: e.quantityDelta,
                logDate: toIsoDate(e.logDate),
                occurredAt: e.occurredAt,
                expiryDate: e.expiryDate ? toIsoDate(e.expiryDate) : null,
              }))
            );
            const alerts = classifyStockAlerts(
              { lowStockThreshold: inv.lowStockThreshold },
              stockBalance.clampedStock,
              activeExpiries,
              date
            );
            const daysUntilExpiry = alerts.nearestExpiryDate
              ? Math.round(
                  (new Date(`${alerts.nearestExpiryDate}T00:00:00.000Z`).getTime() -
                    dateObj.getTime()) /
                    86_400_000
                )
              : null;
            return {
              inventoryItemId: inv.id,
              foodId: inv.foodId,
              name: inv.name,
              currentStock: stockBalance.clampedStock,
              unit: inv.unit,
              daysUntilExpiry,
              expiringSoon: alerts.expiringSoon || alerts.expired,
            };
          });

          const loggedMealTypes = new Set(meals.map((m) => m.mealType));
          const upcomingMessSlots = [];
          if (activeMenu) {
            const cycle = resolveCycleWeekAndDay(
              date,
              toIsoDate(activeMenu.cycleStartDate),
              activeMenu.cycleWeeks
            );
            for (const slot of activeMenu.slots) {
              if (slot.weekIndex !== cycle.weekIndex || slot.dayOfWeek !== cycle.dayOfWeek) {
                continue;
              }
              upcomingMessSlots.push({
                slotId: slot.id,
                mealType: slot.mealType,
                alreadyLogged: loggedMealTypes.has(slot.mealType),
                items: slot.items.map((it) => {
                  const calc = computeNutrients(
                    {
                      basis: it.food.basis,
                      servings: it.food.servings,
                      nutrients: it.food.nutrients,
                    },
                    it.quantity,
                    it.unitLabel,
                    ["kcal", "protein", "fibre"]
                  );
                  return {
                    foodId: it.foodId,
                    foodName: it.food.name,
                    quantity: it.quantity,
                    unitLabel: it.unitLabel,
                    approxKcal: calc.nutrients.kcal ?? null,
                    approxProteinG: calc.nutrients.protein ?? null,
                    approxFibreG: calc.nutrients.fibre ?? null,
                  };
                }),
              });
            }
          }

          const monthSpentInr = expenses.reduce((sum, e) => sum + e.amountInr, 0);

          return buildEatNextRecommendations({
            date,
            user: {
              dietType: profile?.dietType ?? null,
              allergies: profile?.allergies ?? [],
              foodsAvoided: profile?.foodsAvoided ?? [],
              livesInHostelOrPg: profile?.livesInHostelOrPg ?? null,
              hasFridge: profile?.hasFridge ?? null,
              hasKettleOrCooking: profile?.hasKettleOrCooking ?? null,
              specialisedNeedsFlag: profile?.specialisedNeedsFlag ?? false,
              monthlyFoodBudgetInr: profile?.monthlyFoodBudgetInr ?? null,
              monthSpentInr,
            },
            gaps,
            foods: mappedFoods,
            pantryItems: mappedPantry,
            upcomingMessSlots,
          });
        },
        db
      );

      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
