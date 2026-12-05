import type { Prisma, PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import {
  addDaysToDateString,
  aggregateHabitQuantitiesByDate,
  DEFAULT_HABIT_DEFINITIONS,
  DEFAULT_TIMEZONE,
  getDailyRequiredQuantity,
  getLocalDateString,
  getMondayToSundayWeek,
  isDailyHabitDone,
  MAX_EDITABLE_DAYS_PAST,
  parseDateStringToUtcDate,
  PROTEIN_ALTERNATIVES,
  resolveWaterTargetForDate,
  validateEditableDate,
  validateViewDate,
} from "../domain/habits.js";
import { computeWeightStats } from "../domain/health.js";
import {
  classifyStockAlerts,
  computeCurrentStock,
  extractActiveExpiryDates,
} from "../domain/inventory.js";
import {
  normalizeWaterPresets,
  resolveActiveLifeMode,
  SKIP_REASON_TAG_MAP,
} from "../domain/lifeModes.js";
import { computeDayNutritionSummary, computeProteinGap } from "../domain/meals.js";
import { resolveScheduleStatusesForDate } from "../domain/supplements.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

const uuidParamSchema = z.string().uuid("Invalid ID");

const logHabitBodySchema = z.object({
  quantity: z.number().int().min(1).max(20).default(1),
  alternativeKey: z.string().trim().min(1).max(40).nullable().optional(),
  date: z.string().optional(),
  clientRequestId: z.string().trim().min(1).max(100),
});

const hydrationBodySchema = z.object({
  amountMl: z.number().int().min(10).max(5000),
  date: z.string().optional(),
  clientRequestId: z.string().trim().min(1).max(100),
});

const createCustomHabitSchema = z.object({
  label: z.string().trim().min(1, "Habit name is required").max(48),
  kind: z.enum(["DAILY", "WEEKLY"]).default("DAILY"),
  targetCount: z.number().int().min(1).max(10).nullable().optional(),
  icon: z.string().trim().min(1).max(32).default("sparkles"),
});

const updateHabitSchema = z.object({
  label: z.string().trim().min(1).max(48).optional(),
  targetCount: z.number().int().min(1).max(10).nullable().optional(),
  isActive: z.boolean().optional(),
});

const skipContextSchema = z.object({
  date: z.string().optional(),
  reasonTag: z.enum([
    "BUSY_EXAMS",
    "NOT_IN_PG",
    "OUT_OF_STOCK",
    "LOW_APPETITE",
    "TRAVELLING",
    "RESTING",
  ]),
  note: z.string().trim().max(200).nullable().optional(),
});

export async function ensureDefaultHabits(
  tx: Prisma.TransactionClient,
  userId: string
) {
  const existing = await tx.habitDefinition.findMany({
    where: { userId },
    orderBy: { sortOrder: "asc" },
  });
  if (existing.length > 0) {
    return existing;
  }

  await tx.habitDefinition.createMany({
    data: DEFAULT_HABIT_DEFINITIONS.map((d) => ({
      userId,
      key: d.key,
      label: d.label,
      kind: d.kind,
      targetCount: d.targetCount,
      icon: d.icon,
      sortOrder: d.sortOrder,
      isActive: true,
    })),
    skipDuplicates: true,
  });

  return tx.habitDefinition.findMany({
    where: { userId },
    orderBy: { sortOrder: "asc" },
  });
}

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function createDashboardRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  async function getUserToday(tx: Prisma.TransactionClient, userId: string) {
    const profile = await tx.userProfile.findUnique({
      where: { userId },
      select: { timezone: true, dietType: true, foodsAvoided: true, waterPresetsMl: true },
    });
    const timezone = profile?.timezone || DEFAULT_TIMEZONE;
    const today = getLocalDateString(new Date(), timezone);
    return {
      timezone,
      today,
      dietType: profile?.dietType ?? null,
      foodsAvoided: profile?.foodsAvoided ?? [],
      waterPresetsMl: normalizeWaterPresets(profile?.waterPresetsMl),
    };
  }

  router.get("/dashboard", requireAuth, async (req, res, next) => {
    try {
      const auth = req.auth!;
      const requestedDate =
        typeof req.query.date === "string" ? req.query.date : undefined;

      const payload = await withUserDb(
        auth.user.id,
        async (tx) => {
          const { timezone, today, waterPresetsMl } = await getUserToday(tx, auth.user.id);
          const validated = validateViewDate(requestedDate, today);
          if (!validated.ok) {
            throw new AppError(400, validated.code, validated.message);
          }

          const date = validated.date;
          const dateObj = parseDateStringToUtcDate(date);
          const definitions = await ensureDefaultHabits(tx, auth.user.id);
          const activeDefs = definitions.filter((d) => d.isActive);

          const sevenDayDates: string[] = [];
          for (let offset = -6; offset <= 0; offset += 1) {
            sevenDayDates.push(addDaysToDateString(date, offset));
          }

          const { weekStart, weekEnd } = getMondayToSundayWeek(date);
          const minDateStr =
            sevenDayDates[0]! < weekStart ? sevenDayDates[0]! : weekStart;
          const maxDateStr = date > weekEnd ? date : weekEnd;

          const [logs, hydrationEntries, waterTargets, skipContexts, lifeModePeriods] =
            await Promise.all([
              tx.habitLog.findMany({
                where: {
                  userId: auth.user.id,
                  logDate: {
                    gte: parseDateStringToUtcDate(minDateStr),
                    lte: parseDateStringToUtcDate(maxDateStr),
                  },
                },
                orderBy: { createdAt: "desc" },
              }),
              tx.hydrationEntry.findMany({
                where: {
                  userId: auth.user.id,
                  logDate: dateObj,
                },
                orderBy: { loggedAt: "desc" },
              }),
              tx.nutritionTarget.findMany({
                where: {
                  userId: auth.user.id,
                  key: "WATER_ML",
                },
                orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
              }),
              tx.habitSkipContext
                ? tx.habitSkipContext.findMany({
                    where: { userId: auth.user.id, logDate: dateObj },
                  })
                : Promise.resolve([]),
              tx.lifeModePeriod
                ? tx.lifeModePeriod.findMany({
                    where: { userId: auth.user.id, deletedAt: null },
                    orderBy: { createdAt: "desc" },
                    take: 10,
                  })
                : Promise.resolve([]),
            ]);

          // Aggregate habit quantities by habitKey -> dateStr -> quantity (reconciling derived vs manual)
          const qtyByHabitDate = aggregateHabitQuantitiesByDate(logs);
          const logsOnSelectedDate = new Map<string, typeof logs>();

          for (const log of logs) {
            const dStr = toIsoDate(log.logDate);
            if (dStr === date) {
              const list = logsOnSelectedDate.get(log.habitKey) ?? [];
              list.push(log);
              logsOnSelectedDate.set(log.habitKey, list);
            }
          }

          const dailyDefs = activeDefs.filter((d) => d.kind === "DAILY");
          const weeklyDefs = activeDefs.filter((d) => d.kind === "WEEKLY");

          const skipContextMap = new Map(
            skipContexts.map((c) => [
              c.habitKey,
              {
                reasonTag: c.reasonTag,
                reasonLabel: SKIP_REASON_TAG_MAP[c.reasonTag] ?? c.reasonTag,
                note: c.note,
              },
            ])
          );

          const dailyHabits = dailyDefs.map((d) => {
            const loggedQuantity = qtyByHabitDate.get(d.key)?.get(date) ?? 0;
            const requiredQuantity = d.targetCount ?? getDailyRequiredQuantity(d.key);
            const done = d.isCustom
              ? loggedQuantity >= requiredQuantity
              : isDailyHabitDone(d.key, loggedQuantity);
            const alternatives = d.key === "protein" ? PROTEIN_ALTERNATIVES : null;
            return {
              key: d.key,
              label: d.label,
              icon: d.icon,
              isCustom: d.isCustom,
              requiredQuantity,
              loggedQuantity,
              done,
              alternatives,
              skipContext: skipContextMap.get(d.key) ?? null,
              logs: logsOnSelectedDate.get(d.key) ?? [],
            };
          });

          const doneCount = dailyHabits.filter((h) => h.done).length;

          const weeklyHabits = weeklyDefs.map((d) => {
            const dateMap = qtyByHabitDate.get(d.key);
            let count = 0;
            if (dateMap) {
              for (const [dStr, qty] of dateMap.entries()) {
                if (dStr >= weekStart && dStr <= weekEnd && qty >= 1) {
                  count += 1;
                }
              }
            }
            return {
              key: d.key,
              label: d.label,
              icon: d.icon,
              isCustom: d.isCustom,
              targetCount: d.targetCount ?? 1,
              count,
            };
          });

          const sevenDayGrid = {
            dates: sevenDayDates,
            rows: dailyDefs.map((d) => {
              const requiredQuantity = d.targetCount ?? getDailyRequiredQuantity(d.key);
              const dateMap = qtyByHabitDate.get(d.key);
              return {
                key: d.key,
                label: d.label,
                days: sevenDayDates.map((dStr) => {
                  const quantity = dateMap?.get(dStr) ?? 0;
                  return {
                    date: dStr,
                    quantity,
                    requiredQuantity,
                    done: quantity >= requiredQuantity,
                  };
                }),
              };
            }),
          };

          const totalMl = hydrationEntries.reduce((sum, e) => sum + e.amountMl, 0);
          const targetMl = resolveWaterTargetForDate(waterTargets, date, timezone);
          const activeLifeMode = resolveActiveLifeMode(
            lifeModePeriods.map((p) => ({
              id: p.id,
              mode: p.mode,
              startDate: toIsoDate(p.startDate),
              endDate: p.endDate ? toIsoDate(p.endDate) : null,
              pauseReminders: p.pauseReminders,
              softenTargets: p.softenTargets,
              note: p.note,
              deletedAt: p.deletedAt,
              createdAt: p.createdAt,
            })),
            date
          );

          const earliestAllowed = addDaysToDateString(today, -MAX_EDITABLE_DAYS_PAST);

          return {
            date,
            today,
            timezone,
            canGoNext: date < today,
            canGoPrev: true,
            isEditable: date >= earliestAllowed,
            activeLifeMode,
            daily: {
              habits: dailyHabits,
              doneCount,
              totalCount: dailyHabits.length,
            },
            hydration: {
              date,
              totalMl,
              targetMl,
              presetsMl: waterPresetsMl,
              entries: hydrationEntries,
            },
            weekly: {
              weekStart,
              weekEnd,
              habits: weeklyHabits,
            },
            allHabits: definitions.map((d) => ({
              key: d.key,
              label: d.label,
              kind: d.kind,
              icon: d.icon,
              targetCount: d.targetCount,
              isActive: d.isActive,
              isCustom: d.isCustom,
            })),
            sevenDayGrid,
          };
        },
        db
      );

      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  // ── GET /api/home-summary?date=YYYY-MM-DD ──────────────────────────────────
  // Batched single-transaction summary for HomePage (replaces 7 concurrent requests)
  router.get("/home-summary", requireAuth, async (req, res, next) => {
    try {
      const auth = req.auth!;
      const userId = auth.user.id;
      const requestedDate =
        typeof req.query.date === "string" ? req.query.date : undefined;

      const payload = await withUserDb(
        userId,
        async (tx) => {
          const { timezone, today, dietType, foodsAvoided, waterPresetsMl } = await getUserToday(
            tx,
            userId
          );
          const validated = validateViewDate(requestedDate, today);
          if (!validated.ok) {
            throw new AppError(400, validated.code, validated.message);
          }

          const date = validated.date;
          const dateObj = parseDateStringToUtcDate(date);
          const definitions = await ensureDefaultHabits(tx, userId);
          const activeDefs = definitions.filter((d) => d.isActive);

          const sevenDayDates: string[] = [];
          for (let offset = -6; offset <= 0; offset += 1) {
            sevenDayDates.push(addDaysToDateString(date, offset));
          }

          const { weekStart, weekEnd } = getMondayToSundayWeek(date);
          const minDateStr =
            sevenDayDates[0]! < weekStart ? sevenDayDates[0]! : weekStart;
          const maxDateStr = date > weekEnd ? date : weekEnd;
          const weightLookbackStart = addDaysToDateString(date, -30);

          const [
            logs,
            hydrationEntries,
            targets,
            meals,
            recentWeights,
            daySleeps,
            dayOutdoors,
            dayCheckin,
            supplements,
            daySupplementIntakes,
            weekWorkouts,
            dailyReviewRow,
            invItems,
            proteinFoods,
            skipContexts,
            lifeModePeriods,
          ] = await Promise.all([
            tx.habitLog.findMany({
              where: {
                userId,
                logDate: {
                  gte: parseDateStringToUtcDate(minDateStr),
                  lte: parseDateStringToUtcDate(maxDateStr),
                },
              },
              orderBy: { createdAt: "desc" },
            }),
            tx.hydrationEntry.findMany({
              where: { userId, logDate: dateObj },
              orderBy: { loggedAt: "desc" },
            }),
            tx.nutritionTarget.findMany({
              where: {
                userId,
                key: { in: ["WATER_ML", "PROTEIN_G", "KCAL", "FIBRE_G", "WEIGHT_KG", "SLEEP_DURATION_MIN"] },
              },
              orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
            }),
            tx.meal.findMany({
              where: { userId, logDate: dateObj, deletedAt: null },
              include: { items: { select: { nutrients: true } } },
              orderBy: { loggedAt: "asc" },
            }),
            tx.weightEntry.findMany({
              where: {
                userId,
                deletedAt: null,
                logDate: { gte: parseDateStringToUtcDate(weightLookbackStart), lte: dateObj },
              },
              orderBy: { measuredAt: "desc" },
              take: 35,
            }),
            tx.sleepEntry.findMany({
              where: { userId, logDate: dateObj, deletedAt: null },
              orderBy: { wakeAt: "desc" },
            }),
            tx.outdoorEntry.findMany({
              where: { userId, logDate: dateObj, deletedAt: null },
            }),
            tx.dailyCheckin.findUnique({
              where: { userId_logDate: { userId, logDate: dateObj } },
            }),
            tx.supplement.findMany({
              where: { userId, isActive: true, deletedAt: null },
              include: {
                schedules: { where: { deletedAt: null } },
              },
              orderBy: { createdAt: "asc" },
            }),
            tx.supplementIntake.findMany({
              where: { userId, logDate: dateObj, deletedAt: null },
            }),
            tx.workoutSession.findMany({
              where: {
                userId,
                deletedAt: null,
                status: "COMPLETED",
                logDate: {
                  gte: parseDateStringToUtcDate(weekStart),
                  lte: parseDateStringToUtcDate(weekEnd),
                },
              },
              orderBy: { startedAt: "desc" },
            }),
            tx.dailyReview.findUnique({
              where: { userId_logDate: { userId, logDate: dateObj } },
            }),
            tx.inventoryItem.findMany({
              where: { userId, isActive: true, deletedAt: null },
              include: {
                ledgerEntries: {
                  select: { entryType: true, quantityDelta: true, logDate: true, occurredAt: true, expiryDate: true },
                },
              },
            }),
            tx.food.findMany({
              where: { isActive: true, category: { in: ["PROTEIN", "PULSE", "DAIRY"] } },
              include: { nutrients: { where: { nutrientKey: "protein" } } },
              take: 40,
            }),
            tx.habitSkipContext
              ? tx.habitSkipContext.findMany({
                  where: { userId, logDate: dateObj },
                })
              : Promise.resolve([]),
            tx.lifeModePeriod
              ? tx.lifeModePeriod.findMany({
                  where: { userId, deletedAt: null },
                  orderBy: { createdAt: "desc" },
                  take: 10,
                })
              : Promise.resolve([]),
          ]);

          // 1. Dashboard habits & hydration
          const qtyByHabitDate = aggregateHabitQuantitiesByDate(logs);
          const logsOnSelectedDate = new Map<string, typeof logs>();
          for (const log of logs) {
            const dStr = toIsoDate(log.logDate);
            if (dStr === date) {
              const list = logsOnSelectedDate.get(log.habitKey) ?? [];
              list.push(log);
              logsOnSelectedDate.set(log.habitKey, list);
            }
          }

          const dailyDefs = activeDefs.filter((d) => d.kind === "DAILY");
          const weeklyDefs = activeDefs.filter((d) => d.kind === "WEEKLY");

          const skipContextMap = new Map(
            skipContexts.map((c) => [
              c.habitKey,
              {
                reasonTag: c.reasonTag,
                reasonLabel: SKIP_REASON_TAG_MAP[c.reasonTag] ?? c.reasonTag,
                note: c.note,
              },
            ])
          );

          const dailyHabits = dailyDefs.map((d) => {
            const loggedQuantity = qtyByHabitDate.get(d.key)?.get(date) ?? 0;
            const requiredQuantity = d.targetCount ?? getDailyRequiredQuantity(d.key);
            return {
              key: d.key,
              label: d.label,
              icon: d.icon,
              isCustom: d.isCustom,
              requiredQuantity,
              loggedQuantity,
              done: d.isCustom
                ? loggedQuantity >= requiredQuantity
                : isDailyHabitDone(d.key, loggedQuantity),
              alternatives: d.key === "protein" ? PROTEIN_ALTERNATIVES : null,
              skipContext: skipContextMap.get(d.key) ?? null,
              logs: logsOnSelectedDate.get(d.key) ?? [],
            };
          });

          const weeklyHabits = weeklyDefs.map((d) => {
            const dateMap = qtyByHabitDate.get(d.key);
            let count = 0;
            if (dateMap) {
              for (const [dStr, qty] of dateMap.entries()) {
                if (dStr >= weekStart && dStr <= weekEnd && qty >= 1) {
                  count += 1;
                }
              }
            }
            return {
              key: d.key,
              label: d.label,
              icon: d.icon,
              isCustom: d.isCustom,
              targetCount: d.targetCount ?? 1,
              count,
            };
          });

          const sevenDayGrid = {
            dates: sevenDayDates,
            rows: dailyDefs.map((d) => {
              const requiredQuantity = d.targetCount ?? getDailyRequiredQuantity(d.key);
              const dateMap = qtyByHabitDate.get(d.key);
              return {
                key: d.key,
                label: d.label,
                days: sevenDayDates.map((dStr) => {
                  const quantity = dateMap?.get(dStr) ?? 0;
                  return {
                    date: dStr,
                    quantity,
                    requiredQuantity,
                    done: quantity >= requiredQuantity,
                  };
                }),
              };
            }),
          };

          const resolveTargetForDate = (key: string): number | null => {
            const matching = targets.filter((t) => t.key === key);
            return resolveWaterTargetForDate(matching, date, timezone);
          };

          const totalMl = hydrationEntries.reduce((sum, e) => sum + e.amountMl, 0);
          const targetMl = resolveTargetForDate("WATER_ML");
          const earliestAllowed = addDaysToDateString(today, -MAX_EDITABLE_DAYS_PAST);
          const activeLifeMode = resolveActiveLifeMode(
            lifeModePeriods.map((p) => ({
              id: p.id,
              mode: p.mode,
              startDate: toIsoDate(p.startDate),
              endDate: p.endDate ? toIsoDate(p.endDate) : null,
              pauseReminders: p.pauseReminders,
              softenTargets: p.softenTargets,
              note: p.note,
              deletedAt: p.deletedAt,
              createdAt: p.createdAt,
            })),
            date
          );

          const dashboard = {
            date,
            today,
            timezone,
            canGoNext: date < today,
            canGoPrev: true,
            isEditable: date >= earliestAllowed,
            activeLifeMode,
            daily: {
              habits: dailyHabits,
              doneCount: dailyHabits.filter((h) => h.done).length,
              totalCount: dailyHabits.length,
            },
            hydration: {
              date,
              totalMl,
              targetMl,
              presetsMl: waterPresetsMl,
              entries: hydrationEntries,
            },
            weekly: {
              weekStart,
              weekEnd,
              habits: weeklyHabits,
            },
            allHabits: definitions.map((d) => ({
              key: d.key,
              label: d.label,
              kind: d.kind,
              icon: d.icon,
              targetCount: d.targetCount,
              isActive: d.isActive,
              isCustom: d.isCustom,
            })),
            sevenDayGrid,
          };

          // 2. Meals day nutrition summary
          const allMealItemNutrients = meals.flatMap((m) =>
            m.items.map((it) => (it.nutrients as Record<string, number | null>) ?? {})
          );
          const dayNutrition = computeDayNutritionSummary(allMealItemNutrients);
          dayNutrition.mealCount = meals.length;
          const proteinTarget = resolveTargetForDate("PROTEIN_G");
          const kcalTarget = resolveTargetForDate("KCAL");
          const fibreTarget = resolveTargetForDate("FIBRE_G");
          const currentProtein = Number(dayNutrition.totals["protein"] ?? 0);
          const proteinGap =
            proteinTarget !== null && proteinTarget > 0
              ? computeProteinGap(
                  currentProtein,
                  proteinTarget,
                  proteinFoods.map((f) => ({
                    name: f.name,
                    category: f.category,
                    proteinPer100g: f.nutrients[0]?.amountPer100 ?? null,
                  })),
                  { dietType, foodsAvoided }
                )
              : null;

          const mealsSummary = {
            date,
            today,
            isEditable: date >= earliestAllowed,
            mealCount: meals.length,
            dayTotals: dayNutrition,
            proteinTarget,
            targets: {
              kcal: kcalTarget,
              proteinG: proteinTarget,
              fibreG: fibreTarget,
            },
            proteinGap,
          };

          // 3. Health summary (bounded weights + summed daily sleep)
          const sortedAscWeights = [...recentWeights].reverse();
          const weightStats = computeWeightStats(
            sortedAscWeights.map((w) => ({
              logDate: toIsoDate(w.logDate),
              measuredAt: w.measuredAt,
              weightKg: w.weightKg,
            }))
          );
          const totalSleepMinutes = daySleeps.reduce((sum, s) => sum + s.durationMinutes, 0);
          const outdoorTotalMinutes = dayOutdoors.reduce((sum, o) => sum + o.minutes, 0);
          const healthSummary = {
            date,
            latestWeightKg: weightStats.latestWeightKg,
            weeklyAvgWeightKg: weightStats.currentWeekAvgKg,
            lastSleepMinutes: daySleeps.length > 0 ? totalSleepMinutes : null,
            outdoorMinutesToday: dayOutdoors.length > 0 ? outdoorTotalMinutes : null,
            checkinToday: dayCheckin
              ? {
                  energy: dayCheckin.energy,
                  appetite: dayCheckin.appetite,
                  wellness: dayCheckin.wellness,
                }
              : null,
          };

          // 4. Supplements summary
          const mappedSchedules = supplements.flatMap((s) =>
            s.schedules.map((sc) => ({
              id: sc.id,
              supplementId: s.id,
              supplementName: s.name,
              doseQuantity: sc.doseQuantity,
              doseUnit: sc.doseUnit,
              frequency: sc.frequency,
              weekdays: sc.weekdays,
              scheduledTime: sc.scheduledTime,
              startDate: toIsoDate(sc.startDate),
              endDate: sc.endDate ? toIsoDate(sc.endDate) : null,
              reminderEnabled: sc.reminderEnabled,
              isPaused: sc.isPaused,
            }))
          );
          const mappedIntakes = daySupplementIntakes.map((i) => ({
            id: i.id,
            supplementId: i.supplementId,
            scheduleId: i.scheduleId,
            quantity: i.quantity,
            unit: i.unit,
            logDate: toIsoDate(i.logDate),
            status: i.status,
          }));
          const todayDoses = resolveScheduleStatusesForDate(mappedSchedules, mappedIntakes, date);

          const supplementsSummary = {
            date,
            today,
            isEditable: date >= earliestAllowed,
            activeCount: supplements.length,
            todayDoses,
          };

          // 5. Workouts summary
          const strengthTarget =
            weeklyDefs.find((h) => h.key === "strength_training")?.targetCount ?? 3;
          const workoutsSummary = {
            date,
            today,
            isEditable: date >= earliestAllowed,
            todayWorkouts: weekWorkouts
              .filter((w) => toIsoDate(w.logDate) === date)
              .map((w) => ({
                id: w.id,
                category: w.category,
                title: w.title,
                durationMinutes: w.durationMinutes,
                status: w.status,
              })),
            weeklySummary: {
              weekStart,
              weekEnd,
              totalSessions: weekWorkouts.length,
              strengthSessions: weekWorkouts.filter((w) => w.category === "STRENGTH").length,
              strengthTarget,
            },
          };

          // 6. Daily review
          const dailyReview = {
            date,
            today,
            completed: Boolean(dailyReviewRow),
            completedAt: dailyReviewRow?.completedAt?.toISOString() ?? null,
          };

          // 7. Pantry alert items only (lightweight)
          const pantryAlerts = invItems
            .map((item) => {
              const mapped = item.ledgerEntries.map((e) => ({
                entryType: e.entryType,
                quantityDelta: e.quantityDelta,
                logDate: toIsoDate(e.logDate),
                occurredAt: e.occurredAt,
                expiryDate: e.expiryDate ? toIsoDate(e.expiryDate) : null,
              }));
              const { clampedStock } = computeCurrentStock(mapped);
              const expiryDates = extractActiveExpiryDates(mapped);
              const alerts = classifyStockAlerts(
                { lowStockThreshold: item.lowStockThreshold },
                clampedStock,
                expiryDates,
                today
              );
              return {
                id: item.id,
                name: item.name,
                unit: item.unit,
                currentStock: clampedStock,
                alerts,
              };
            })
            .filter((it) => it.alerts.lowStock || it.alerts.expiringSoon || it.alerts.expired);

          return {
            dashboard,
            mealsSummary,
            healthSummary,
            supplementsSummary,
            workoutsSummary,
            dailyReview,
            pantryAlerts,
          };
        },
        db
      );

      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  router.post("/habits/:key/log", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const habitKey = typeof req.params.key === "string" ? req.params.key : "";
      if (!habitKey || habitKey.length > 60) {
        throw new AppError(400, "INVALID_HABIT_KEY", "Invalid habit key");
      }

      const parsed = logHabitBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid habit log payload", {
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        });
      }

      const body = parsed.data;
      const auth = req.auth!;

      const result = await withUserDb(
        auth.user.id,
        async (tx) => {
          const { today } = await getUserToday(tx, auth.user.id);
          const validated = validateEditableDate(body.date, today);
          if (!validated.ok) {
            throw new AppError(400, validated.code, validated.message);
          }

          const defs = await ensureDefaultHabits(tx, auth.user.id);
          const def = defs.find((d) => d.key === habitKey && d.isActive);
          if (!def) {
            throw new AppError(404, "HABIT_NOT_FOUND", "Habit not found");
          }

          const existing = await tx.habitLog.findUnique({
            where: {
              userId_clientRequestId: {
                userId: auth.user.id,
                clientRequestId: body.clientRequestId,
              },
            },
          });
          if (existing) {
            return { log: existing, idempotentReplay: true };
          }

          const log = await tx.habitLog.create({
            data: {
              userId: auth.user.id,
              habitKey,
              logDate: parseDateStringToUtcDate(validated.date),
              quantity: body.quantity,
              alternativeKey: body.alternativeKey ?? null,
              source: "MANUAL",
              clientRequestId: body.clientRequestId,
            },
          });
          return { log, idempotentReplay: false };
        },
        db
      );

      res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/habits/logs/:id", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        throw new AppError(400, "INVALID_LOG_ID", "Invalid habit log ID");
      }

      const auth = req.auth!;
      const deleted = await withUserDb(
        auth.user.id,
        (tx) =>
          tx.habitLog.deleteMany({
            where: { id: parsedId.data, userId: auth.user.id },
          }),
        db
      );

      if (deleted.count === 0) {
        throw new AppError(404, "LOG_NOT_FOUND", "Habit log not found");
      }

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post("/hydration", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsed = hydrationBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid hydration payload", {
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        });
      }

      const body = parsed.data;
      const auth = req.auth!;

      const result = await withUserDb(
        auth.user.id,
        async (tx) => {
          const { today } = await getUserToday(tx, auth.user.id);
          const validated = validateEditableDate(body.date, today);
          if (!validated.ok) {
            throw new AppError(400, validated.code, validated.message);
          }

          const existing = await tx.hydrationEntry.findUnique({
            where: {
              userId_clientRequestId: {
                userId: auth.user.id,
                clientRequestId: body.clientRequestId,
              },
            },
          });
          if (existing) {
            return { entry: existing, idempotentReplay: true };
          }

          const entry = await tx.hydrationEntry.create({
            data: {
              userId: auth.user.id,
              amountMl: body.amountMl,
              logDate: parseDateStringToUtcDate(validated.date),
              loggedAt: new Date(),
              source: "MANUAL",
              clientRequestId: body.clientRequestId,
            },
          });
          return { entry, idempotentReplay: false };
        },
        db
      );

      res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/hydration/:id", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.id);
      if (!parsedId.success) {
        throw new AppError(400, "INVALID_HYDRATION_ID", "Invalid hydration entry ID");
      }

      const auth = req.auth!;
      const deleted = await withUserDb(
        auth.user.id,
        (tx) =>
          tx.hydrationEntry.deleteMany({
            where: { id: parsedId.data, userId: auth.user.id },
          }),
        db
      );

      if (deleted.count === 0) {
        throw new AppError(404, "HYDRATION_NOT_FOUND", "Hydration entry not found");
      }

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ── Batch 4: Custom Habit Builder, Diet Packs & Skip Context Tags ───────────

  // POST /api/habits (create a custom daily or weekly habit)
  router.post("/habits", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsed = createCustomHabitSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid habit payload", parsed.error.flatten());
      }

      const auth = req.auth!;
      const habit = await withUserDb(
        auth.user.id,
        async (tx) => {
          const existing = await ensureDefaultHabits(tx, auth.user.id);
          const slugBase = parsed.data.label
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 28) || "habit";
          const key = `custom_${slugBase}_${Date.now().toString(36).slice(-4)}`;
          const maxSort = existing.reduce((m, d) => Math.max(m, d.sortOrder), 0);

          return tx.habitDefinition.create({
            data: {
              userId: auth.user.id,
              key,
              label: parsed.data.label,
              kind: parsed.data.kind,
              targetCount:
                parsed.data.targetCount ?? (parsed.data.kind === "WEEKLY" ? 3 : 1),
              icon: parsed.data.icon,
              sortOrder: maxSort + 1,
              isActive: true,
              isCustom: true,
            },
          });
        },
        db
      );

      res.status(201).json({ habit });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/habits/:key (archive/restore or update label/targetCount)
  router.patch("/habits/:key", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const habitKey = typeof req.params["key"] === "string" ? req.params["key"] : "";
      if (!habitKey || habitKey.length > 60) {
        throw new AppError(400, "INVALID_HABIT_KEY", "Invalid habit key");
      }

      const parsed = updateHabitSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid habit update", parsed.error.flatten());
      }

      const auth = req.auth!;
      const updated = await withUserDb(
        auth.user.id,
        async (tx) => {
          const defs = await ensureDefaultHabits(tx, auth.user.id);
          const target = defs.find((d) => d.key === habitKey);
          if (!target) {
            throw new AppError(404, "HABIT_NOT_FOUND", "Habit not found");
          }

          return tx.habitDefinition.update({
            where: { id: target.id },
            data: {
              ...(parsed.data.label !== undefined ? { label: parsed.data.label } : {}),
              ...(parsed.data.targetCount !== undefined
                ? { targetCount: parsed.data.targetCount }
                : {}),
              ...(parsed.data.isActive !== undefined
                ? {
                    isActive: parsed.data.isActive,
                    archivedAt: parsed.data.isActive ? null : new Date(),
                  }
                : {}),
            },
          });
        },
        db
      );

      res.json({ habit: updated });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/habits/apply-diet-pack (tailors default habits to profile diet type, reversible)
  router.post("/habits/apply-diet-pack", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const auth = req.auth!;
      const result = await withUserDb(
        auth.user.id,
        async (tx) => {
          const { dietType } = await getUserToday(tx, auth.user.id);
          const defs = await ensureDefaultHabits(tx, auth.user.id);

          const toHide = new Set<string>();
          if (dietType === "VEGETARIAN" || dietType === "EGGETARIAN") {
            toHide.add("chicken_or_fish");
          } else if (dietType === "VEGAN") {
            toHide.add("chicken_or_fish");
            toHide.add("dairy");
          }

          const updatedKeys: string[] = [];
          for (const d of defs) {
            if (d.isCustom) continue;
            const shouldBeActive = !toHide.has(d.key);
            if (d.isActive !== shouldBeActive) {
              await tx.habitDefinition.update({
                where: { id: d.id },
                data: {
                  isActive: shouldBeActive,
                  archivedAt: shouldBeActive ? null : new Date(),
                },
              });
              updatedKeys.push(d.key);
            }
          }

          return { dietType, updatedKeys };
        },
        db
      );

      res.json({ ok: true, ...result });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/habits/:key/skip-context (optional neutral note for why a habit wasn't logged today)
  router.post("/habits/:key/skip-context", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const habitKey = typeof req.params["key"] === "string" ? req.params["key"] : "";
      if (!habitKey || habitKey.length > 60) {
        throw new AppError(400, "INVALID_HABIT_KEY", "Invalid habit key");
      }

      const parsed = skipContextSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid context tag payload", parsed.error.flatten());
      }

      const auth = req.auth!;
      const saved = await withUserDb(
        auth.user.id,
        async (tx) => {
          const { today } = await getUserToday(tx, auth.user.id);
          const validated = validateEditableDate(parsed.data.date, today);
          if (!validated.ok) {
            throw new AppError(400, validated.code, validated.message);
          }

          const defs = await ensureDefaultHabits(tx, auth.user.id);
          const def = defs.find((d) => d.key === habitKey);
          if (!def) {
            throw new AppError(404, "HABIT_NOT_FOUND", "Habit not found");
          }

          const logDateObj = parseDateStringToUtcDate(validated.date);
          const existing = await tx.habitSkipContext.findUnique({
            where: {
              userId_habitKey_logDate: {
                userId: auth.user.id,
                habitKey,
                logDate: logDateObj,
              },
            },
          });

          if (existing) {
            return tx.habitSkipContext.update({
              where: { id: existing.id },
              data: {
                reasonTag: parsed.data.reasonTag,
                note: parsed.data.note ?? null,
              },
            });
          }

          return tx.habitSkipContext.create({
            data: {
              userId: auth.user.id,
              habitKey,
              logDate: logDateObj,
              reasonTag: parsed.data.reasonTag,
              note: parsed.data.note ?? null,
            },
          });
        },
        db
      );

      res.status(201).json({
        context: {
          id: saved.id,
          habitKey: saved.habitKey,
          logDate: toIsoDate(saved.logDate),
          reasonTag: saved.reasonTag,
          reasonLabel: SKIP_REASON_TAG_MAP[saved.reasonTag] ?? saved.reasonTag,
          note: saved.note,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/habits/:key/skip-context?date=YYYY-MM-DD
  router.delete("/habits/:key/skip-context", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const habitKey = typeof req.params["key"] === "string" ? req.params["key"] : "";
      const rawDate = typeof req.query["date"] === "string" ? req.query["date"] : undefined;
      const auth = req.auth!;

      await withUserDb(
        auth.user.id,
        async (tx) => {
          const { today } = await getUserToday(tx, auth.user.id);
          const validated = validateEditableDate(rawDate, today);
          if (!validated.ok) {
            throw new AppError(400, validated.code, validated.message);
          }

          await tx.habitSkipContext.deleteMany({
            where: {
              userId: auth.user.id,
              habitKey,
              logDate: parseDateStringToUtcDate(validated.date),
            },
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
