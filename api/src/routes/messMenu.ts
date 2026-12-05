import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import { computeNutrients } from "../domain/foods.js";
import {
  DEFAULT_TIMEZONE,
  getLocalDateString,
  parseDateStringToUtcDate,
  validateEditableDate,
  validateViewDate,
} from "../domain/habits.js";
import { computeMealItemSnapshot } from "../domain/meals.js";
import {
  buildStarterPgMenuSlots,
  MESS_MEAL_ORDER,
  resolveCycleWeekAndDay,
} from "../domain/messMenu.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { deductInventoryForMealItems } from "../lib/inventoryDeduction.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

const mealTypeSchema = z.enum([
  "BREAKFAST",
  "LUNCH",
  "DINNER",
  "MORNING_SNACK",
  "EVENING_SNACK",
  "OTHER",
]);

const upsertMenuSchema = z.object({
  name: z.string().trim().min(1, "Menu name is required").max(80),
  cycleWeeks: z.number().int().min(1).max(4).default(1),
  cycleStartDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "cycleStartDate must be YYYY-MM-DD")
    .optional(),
});

const slotItemInputSchema = z.object({
  foodId: z.string().uuid("Invalid food ID"),
  quantity: z.number().positive().max(10000),
  unitLabel: z.string().trim().min(1).max(60),
});

const upsertSlotSchema = z.object({
  weekIndex: z.number().int().min(0).max(3).default(0),
  dayOfWeek: z.number().int().min(0).max(6),
  mealType: mealTypeSchema,
  notes: z.string().trim().max(240).nullable().optional(),
  items: z.array(slotItemInputSchema).min(1, "Add at least one item").max(20),
});

const logSlotBodySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD")
    .optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  clientRequestId: z.string().trim().min(1).max(120).optional(),
  deductInventory: z.boolean().default(false),
});

const uuidSchema = z.string().uuid("Invalid ID");

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function createMessMenuRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  router.get("/mess-menu", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const requestedDate = typeof req.query.date === "string" ? req.query.date : undefined;

      const result = await withUserDb(
        userId,
        async (tx) => {
          const profile = await tx.userProfile.findUnique({
            where: { userId },
            select: { timezone: true, dietType: true },
          });
          const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;
          const today = getLocalDateString(new Date(), timezone);
          const validated = validateViewDate(requestedDate, today);
          if (!validated.ok) {
            throw new AppError(400, validated.code, validated.message);
          }
          const date = validated.date;
          const dateObj = parseDateStringToUtcDate(date);

          const [menu, dayMeals] = await Promise.all([
            tx.messMenu.findFirst({
              where: { userId, isActive: true },
              include: {
                slots: {
                  orderBy: [{ weekIndex: "asc" }, { dayOfWeek: "asc" }],
                  include: {
                    items: {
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
                },
              },
            }),
            tx.meal.findMany({
              where: { userId, logDate: dateObj, deletedAt: null },
              select: { id: true, mealType: true },
            }),
          ]);

          if (!menu) {
            return {
              date,
              today,
              menu: null,
              todayCycle: null,
              todaySlots: [],
            };
          }

          const loggedTypes = new Set(dayMeals.map((m) => m.mealType));
          const cycleStartStr = toIsoDate(menu.cycleStartDate);
          const todayCycle = resolveCycleWeekAndDay(date, cycleStartStr, menu.cycleWeeks);

          const formatSlot = (slot: (typeof menu.slots)[number]) => {
            let totalKcal = 0;
            let totalProtein = 0;
            let totalFibre = 0;
            let hasKcal = false;
            let hasProtein = false;
            let hasFibre = false;

            const formattedItems = slot.items.map((it) => {
              const computed = computeNutrients(
                {
                  basis: it.food.basis,
                  servings: it.food.servings,
                  nutrients: it.food.nutrients,
                },
                it.quantity,
                it.unitLabel,
                ["kcal", "protein", "fibre"]
              );
              const kcal = computed.nutrients.kcal ?? null;
              const protein = computed.nutrients.protein ?? null;
              const fibre = computed.nutrients.fibre ?? null;
              if (kcal != null) {
                totalKcal += kcal;
                hasKcal = true;
              }
              if (protein != null) {
                totalProtein += protein;
                hasProtein = true;
              }
              if (fibre != null) {
                totalFibre += fibre;
                hasFibre = true;
              }

              return {
                id: it.id,
                foodId: it.foodId,
                foodName: it.food.name,
                category: it.food.category,
                quantity: it.quantity,
                unitLabel: it.unitLabel,
                approxKcal: kcal != null ? Math.round(kcal) : null,
                approxProteinG: protein != null ? Number(protein.toFixed(1)) : null,
                approxFibreG: fibre != null ? Number(fibre.toFixed(1)) : null,
              };
            });

            return {
              id: slot.id,
              weekIndex: slot.weekIndex,
              dayOfWeek: slot.dayOfWeek,
              mealType: slot.mealType,
              notes: slot.notes,
              alreadyLogged:
                slot.weekIndex === todayCycle.weekIndex &&
                slot.dayOfWeek === todayCycle.dayOfWeek &&
                loggedTypes.has(slot.mealType),
              approxTotals: {
                kcal: hasKcal ? Math.round(totalKcal) : null,
                proteinG: hasProtein ? Number(totalProtein.toFixed(1)) : null,
                fibreG: hasFibre ? Number(totalFibre.toFixed(1)) : null,
              },
              items: formattedItems,
            };
          };

          const allSlots = menu.slots.map(formatSlot);
          const todaySlots = allSlots
            .filter(
              (s) =>
                s.weekIndex === todayCycle.weekIndex && s.dayOfWeek === todayCycle.dayOfWeek
            )
            .sort(
              (a, b) =>
                MESS_MEAL_ORDER.indexOf(a.mealType) - MESS_MEAL_ORDER.indexOf(b.mealType)
            );

          return {
            date,
            today,
            menu: {
              id: menu.id,
              name: menu.name,
              cycleWeeks: menu.cycleWeeks,
              cycleStartDate: cycleStartStr,
              slots: allSlots,
            },
            todayCycle,
            todaySlots,
          };
        },
        db
      );

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.put("/mess-menu", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsed = upsertMenuSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid mess menu settings");
      }
      const userId = req.auth!.user.id;
      const body = parsed.data;

      const menu = await withUserDb(
        userId,
        async (tx) => {
          const profile = await tx.userProfile.findUnique({
            where: { userId },
            select: { timezone: true },
          });
          const today = getLocalDateString(new Date(), profile?.timezone ?? DEFAULT_TIMEZONE);
          const startDate = parseDateStringToUtcDate(body.cycleStartDate ?? today);

          const existing = await tx.messMenu.findFirst({
            where: { userId, isActive: true },
          });

          if (existing) {
            return tx.messMenu.update({
              where: { id: existing.id },
              data: {
                name: body.name,
                cycleWeeks: body.cycleWeeks,
                cycleStartDate: startDate,
              },
            });
          }

          return tx.messMenu.create({
            data: {
              userId,
              name: body.name,
              cycleWeeks: body.cycleWeeks,
              cycleStartDate: startDate,
              isActive: true,
            },
          });
        },
        db
      );

      res.json({
        menu: {
          id: menu.id,
          name: menu.name,
          cycleWeeks: menu.cycleWeeks,
          cycleStartDate: toIsoDate(menu.cycleStartDate),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.put("/mess-menu/slots", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsed = upsertSlotSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid mess menu slot", {
          issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        });
      }
      const userId = req.auth!.user.id;
      const body = parsed.data;

      const slot = await withUserDb(
        userId,
        async (tx) => {
          const profile = await tx.userProfile.findUnique({
            where: { userId },
            select: { timezone: true },
          });
          const today = getLocalDateString(new Date(), profile?.timezone ?? DEFAULT_TIMEZONE);

          let menu = await tx.messMenu.findFirst({ where: { userId, isActive: true } });
          if (!menu) {
            menu = await tx.messMenu.create({
              data: {
                userId,
                name: "PG / Hostel Menu",
                cycleWeeks: 1,
                cycleStartDate: parseDateStringToUtcDate(today),
                isActive: true,
              },
            });
          }

          // Verify all referenced foods exist and are active
          const foodIds = [...new Set(body.items.map((i) => i.foodId))];
          const foods = await tx.food.findMany({
            where: { id: { in: foodIds }, isActive: true },
            select: { id: true },
          });
          if (foods.length !== foodIds.length) {
            throw new AppError(400, "INVALID_FOOD_ID", "One or more selected foods were not found");
          }

          const existingSlot = await tx.messMenuSlot.findFirst({
            where: {
              menuId: menu.id,
              weekIndex: body.weekIndex,
              dayOfWeek: body.dayOfWeek,
              mealType: body.mealType,
            },
          });

          if (existingSlot) {
            await tx.messMenuSlotItem.deleteMany({ where: { slotId: existingSlot.id } });
            return tx.messMenuSlot.update({
              where: { id: existingSlot.id },
              data: {
                notes: body.notes ?? null,
                items: {
                  create: body.items.map((it, idx) => ({
                    userId,
                    foodId: it.foodId,
                    quantity: it.quantity,
                    unitLabel: it.unitLabel,
                    sortOrder: idx,
                  })),
                },
              },
              include: { items: true },
            });
          }

          return tx.messMenuSlot.create({
            data: {
              userId,
              menuId: menu.id,
              weekIndex: body.weekIndex,
              dayOfWeek: body.dayOfWeek,
              mealType: body.mealType,
              notes: body.notes ?? null,
              items: {
                create: body.items.map((it, idx) => ({
                  userId,
                  foodId: it.foodId,
                  quantity: it.quantity,
                  unitLabel: it.unitLabel,
                  sortOrder: idx,
                })),
              },
            },
            include: { items: true },
          });
        },
        db
      );

      res.status(200).json({ slot });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/mess-menu/slots/:id", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsedId = uuidSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        throw new AppError(400, "INVALID_SLOT_ID", "Invalid slot ID");
      }
      const userId = req.auth!.user.id;

      await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.messMenuSlot.findFirst({
            where: { id: parsedId.data, userId },
          });
          if (!existing) {
            throw new AppError(404, "SLOT_NOT_FOUND", "Menu slot not found");
          }
          await tx.messMenuSlot.delete({ where: { id: existing.id } });
        },
        db
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post("/mess-menu/seed-pg-starter", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;

      const created = await withUserDb(
        userId,
        async (tx) => {
          const [profile, catalog] = await Promise.all([
            tx.userProfile.findUnique({
              where: { userId },
              select: { timezone: true, dietType: true },
            }),
            tx.food.findMany({
              where: { isActive: true },
              include: { servings: true },
            }),
          ]);

          const today = getLocalDateString(new Date(), profile?.timezone ?? DEFAULT_TIMEZONE);
          let menu = await tx.messMenu.findFirst({ where: { userId, isActive: true } });
          if (!menu) {
            menu = await tx.messMenu.create({
              data: {
                userId,
                name: "South Indian PG Menu",
                cycleWeeks: 1,
                cycleStartDate: parseDateStringToUtcDate(today),
                isActive: true,
              },
            });
          } else {
            await tx.messMenuSlot.deleteMany({ where: { menuId: menu.id, userId } });
          }

          const starterSlots = buildStarterPgMenuSlots(catalog, profile?.dietType);
          for (const plan of starterSlots) {
            await tx.messMenuSlot.create({
              data: {
                userId,
                menuId: menu.id,
                weekIndex: plan.weekIndex,
                dayOfWeek: plan.dayOfWeek,
                mealType: plan.mealType,
                notes: plan.notes,
                items: {
                  create: plan.items.map((it, idx) => ({
                    userId,
                    foodId: it.foodId,
                    quantity: it.quantity,
                    unitLabel: it.unitLabel,
                    sortOrder: idx,
                  })),
                },
              },
            });
          }

          return { menuId: menu.id, slotCount: starterSlots.length };
        },
        db
      );

      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  router.post("/mess-menu/slots/:id/log", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsedId = uuidSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        throw new AppError(400, "INVALID_SLOT_ID", "Invalid slot ID");
      }
      const parsedBody = logSlotBodySchema.safeParse(req.body ?? {});
      if (!parsedBody.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid log payload");
      }

      const userId = req.auth!.user.id;
      const body = parsedBody.data;

      const logged = await withUserDb(
        userId,
        async (tx) => {
          const [profile, slot, allNutrients] = await Promise.all([
            tx.userProfile.findUnique({
              where: { userId },
              select: { timezone: true },
            }),
            tx.messMenuSlot.findFirst({
              where: { id: parsedId.data, userId },
              include: {
                items: {
                  orderBy: { sortOrder: "asc" },
                  include: {
                    food: {
                      include: { servings: true, nutrients: true },
                    },
                  },
                },
              },
            }),
            tx.nutrient.findMany({ select: { key: true } }),
          ]);

          if (!slot || slot.items.length === 0) {
            throw new AppError(404, "SLOT_NOT_FOUND", "Menu slot not found or empty");
          }

          const timezone = profile?.timezone ?? DEFAULT_TIMEZONE;
          const today = getLocalDateString(new Date(), timezone);
          const dateCheck = validateEditableDate(body.date, today);
          if (!dateCheck.ok) {
            throw new AppError(400, dateCheck.code, dateCheck.message);
          }

          const targetDate = dateCheck.date;
          const logDate = parseDateStringToUtcDate(targetDate);
          const clientRequestId =
            body.clientRequestId ?? `mess-slot:${slot.id}:${targetDate}:${crypto.randomUUID()}`;

          const existing = await tx.meal.findUnique({
            where: { userId_clientRequestId: { userId, clientRequestId } },
            include: { items: true },
          });
          if (existing) {
            if (existing.deletedAt) {
              throw new AppError(409, "DUPLICATE_DELETED_REQUEST", "This meal was already deleted");
            }
            return { meal: existing, idempotentReplay: true };
          }

          const allNutrientKeys = allNutrients.map((n) => n.key);
          const preparedItems = slot.items.map((item) => {
            const snap = computeMealItemSnapshot(
              {
                basis: item.food.basis,
                servings: item.food.servings,
                nutrients: item.food.nutrients,
              },
              item.quantity,
              item.unitLabel,
              allNutrientKeys
            );
            return {
              foodId: item.foodId,
              quantity: item.quantity,
              unit: item.unitLabel,
              amountInBasis: snap.basisAmount,
              nutrients: snap.nutrients,
              unknownKeys: snap.unknownKeys,
              basis: item.food.basis,
            };
          });

          const meal = await tx.meal.create({
            data: {
              userId,
              mealType: slot.mealType,
              loggedAt: new Date(),
              logDate,
              notes: body.notes ?? slot.notes ?? "Logged from PG mess menu",
              source: "TEMPLATE",
              clientRequestId,
              items: {
                create: preparedItems.map((it) => ({
                  userId,
                  foodId: it.foodId,
                  quantity: it.quantity,
                  unit: it.unit,
                  amountInBasis: it.amountInBasis,
                  nutrients: it.nutrients as Record<string, number | null>,
                  unknownKeys: it.unknownKeys,
                })),
              },
            },
            include: { items: true },
          });

          if (body.deductInventory) {
            await deductInventoryForMealItems(
              tx,
              userId,
              meal.items.map((mi, idx) => ({
                id: mi.id,
                foodId: mi.foodId,
                amountInBasis: mi.amountInBasis,
                basisUnit: preparedItems[idx]!.basis,
              })),
              targetDate
            );
          }

          return { meal, idempotentReplay: false };
        },
        db
      );

      res.status(logged.idempotentReplay ? 200 : 201).json(logged);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
