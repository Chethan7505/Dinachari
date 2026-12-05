import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import {
  buildAnalyticsReport,
  getMonthlyPeriodBounds,
  getWeeklyPeriodBounds,
  isValidMonthString,
  type AnalyticsPeriodInput,
  type PeriodBounds,
} from "../domain/analytics.js";
import type { ExpenseCategoryKey } from "../domain/expenses.js";
import {
  DEFAULT_TIMEZONE,
  getLocalDateString,
  isValidIsoDateString,
  parseDateStringToUtcDate,
} from "../domain/habits.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";

const exportQuerySchema = z.object({
  period: z.enum(["weekly", "monthly"]),
  date: z.string().trim().min(1),
});

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function createAnalyticsRouter(deps: { db: PrismaClient }): Router {
  const { db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);

  async function loadReportForBounds(
    userId: string,
    bounds: PeriodBounds,
    tz: string
  ) {
    return withUserDb(
      userId,
      async (tx) => {
        const prevStartUtc = parseDateStringToUtcDate(bounds.prevStartDate);
        const endUtc = parseDateStringToUtcDate(bounds.endDate);

        const [
          profile,
          habits,
          habitLogs,
          hydrationEntries,
          targets,
          meals,
          weightEntries,
          sleepEntries,
          outdoorEntries,
          checkins,
          supplementLogs,
          workoutSessions,
          expenses,
          wasteEntries,
          activitySummaries,
        ] = await Promise.all([
          tx.userProfile.findUnique({
            where: { userId },
            select: { timezone: true, monthlyFoodBudgetInr: true },
          }),
          tx.habitDefinition.findMany({
            where: { userId, isActive: true },
            orderBy: { sortOrder: "asc" },
            select: { key: true, label: true, kind: true, targetCount: true },
          }),
          tx.habitLog.findMany({
            where: { userId, logDate: { gte: prevStartUtc, lte: endUtc } },
            select: {
              habitKey: true,
              logDate: true,
              quantity: true,
              source: true,
              sourceRecordId: true,
              mealId: true,
            },
          }),
          tx.hydrationEntry.findMany({
            where: { userId, logDate: { gte: prevStartUtc, lte: endUtc } },
            select: { logDate: true, amountMl: true },
          }),
          tx.nutritionTarget.findMany({
            where: {
              userId,
              effectiveFrom: { lte: new Date(`${bounds.endDate}T23:59:59.999Z`) },
              key: {
                in: [
                  "WATER_ML",
                  "PROTEIN_G",
                  "FIBRE_G",
                  "KCAL",
                  "WEIGHT_KG",
                  "SLEEP_DURATION_MIN",
                ],
              },
            },
            orderBy: { effectiveFrom: "desc" },
            select: { key: true, value: true },
          }),
          tx.meal.findMany({
            where: { userId, logDate: { gte: prevStartUtc, lte: endUtc }, deletedAt: null },
            select: {
              logDate: true,
              mealType: true,
              satisfaction: true,
              fullness: true,
              items: { select: { nutrients: true } },
            },
          }),
          tx.weightEntry.findMany({
            where: { userId, logDate: { gte: prevStartUtc, lte: endUtc }, deletedAt: null },
            select: { logDate: true, measuredAt: true, weightKg: true },
          }),
          tx.sleepEntry.findMany({
            where: { userId, logDate: { gte: prevStartUtc, lte: endUtc }, deletedAt: null },
            select: { logDate: true, sleepStart: true, wakeAt: true, durationMinutes: true },
          }),
          tx.outdoorEntry.findMany({
            where: { userId, logDate: { gte: prevStartUtc, lte: endUtc }, deletedAt: null },
            select: { logDate: true, minutes: true },
          }),
          tx.dailyCheckin.findMany({
            where: { userId, logDate: { gte: prevStartUtc, lte: endUtc } },
            select: { logDate: true, energy: true, appetite: true, wellness: true },
          }),
          tx.supplementIntake.findMany({
            where: { userId, logDate: { gte: prevStartUtc, lte: endUtc }, deletedAt: null },
            select: { logDate: true, status: true },
          }),
          tx.workoutSession.findMany({
            where: {
              userId,
              logDate: { gte: prevStartUtc, lte: endUtc },
              deletedAt: null,
              status: "COMPLETED",
            },
            select: { logDate: true, category: true, durationMinutes: true },
          }),
          tx.expenseEntry.findMany({
            where: { userId, logDate: { gte: prevStartUtc, lte: endUtc }, deletedAt: null },
            select: { logDate: true, amountInr: true, category: true },
          }),
          tx.inventoryLedgerEntry.findMany({
            where: {
              userId,
              entryType: "EXPIRED_WASTE",
              logDate: { gte: prevStartUtc, lte: endUtc },
            },
            select: { logDate: true, quantityDelta: true },
          }),
          typeof tx.dailyActivitySummary?.findMany === "function"
            ? tx.dailyActivitySummary.findMany({
                where: { userId, logDate: { gte: prevStartUtc, lte: endUtc }, deletedAt: null },
                select: {
                  logDate: true,
                  steps: true,
                  distanceMeters: true,
                  activeCaloriesKcal: true,
                  restingHeartRateBpm: true,
                  spo2Pct: true,
                },
              })
            : Promise.resolve([]),
        ]);

        const latestTarget = (k: string): number | null =>
          targets.find((t) => t.key === k)?.value ?? null;

        const targetObj = {
          waterMl: latestTarget("WATER_ML"),
          proteinG: latestTarget("PROTEIN_G"),
          fibreG: latestTarget("FIBRE_G"),
          kcal: latestTarget("KCAL"),
          weightKg: latestTarget("WEIGHT_KG"),
          sleepMin: latestTarget("SLEEP_DURATION_MIN"),
        };

        const effectiveTz = profile?.timezone || tz;
        const budget = profile?.monthlyFoodBudgetInr ?? null;

        const sliceForRange = (start: string, end: string): AnalyticsPeriodInput => {
          const inRange = (d: Date) => {
            const s = toIsoDate(d);
            return s >= start && s <= end;
          };

          return {
            period: bounds.period,
            startDate: start,
            endDate: end,
            timezone: effectiveTz,
            habits: habits.map((h) => ({
              key: h.key,
              label: h.label,
              kind: h.kind as "DAILY" | "WEEKLY",
              targetCount: h.targetCount,
            })),
            habitLogs: habitLogs
              .filter((l) => inRange(l.logDate))
              .map((l) => ({
                habitKey: l.habitKey,
                logDate: toIsoDate(l.logDate),
                quantity: l.quantity ?? 1,
                source: l.source ?? "MANUAL",
                sourceRecordId: l.sourceRecordId ?? null,
                mealId: l.mealId ?? null,
              })),
            hydrationEntries: hydrationEntries
              .filter((h) => inRange(h.logDate))
              .map((h) => ({ logDate: toIsoDate(h.logDate), amountMl: h.amountMl })),
            targets: targetObj,
            meals: meals
              .filter((m) => inRange(m.logDate))
              .map((m) => ({
                logDate: toIsoDate(m.logDate),
                mealType: m.mealType,
                satisfaction: m.satisfaction,
                fullness: m.fullness,
                items: m.items.map((i) => ({
                  nutrients: (i.nutrients as Record<string, number | null>) ?? {},
                })),
              })),
            weightEntries: weightEntries
              .filter((w) => inRange(w.logDate))
              .map((w) => ({
                logDate: toIsoDate(w.logDate),
                measuredAt: w.measuredAt,
                weightKg: w.weightKg,
              })),
            sleepEntries: sleepEntries
              .filter((s) => inRange(s.logDate))
              .map((s) => ({
                logDate: toIsoDate(s.logDate),
                sleepStart: s.sleepStart,
                wakeAt: s.wakeAt,
                durationMinutes: s.durationMinutes,
              })),
            outdoorEntries: outdoorEntries
              .filter((o) => inRange(o.logDate))
              .map((o) => ({
                logDate: toIsoDate(o.logDate),
                durationMinutes: o.minutes,
              })),
            checkins: checkins
              .filter((c) => inRange(c.logDate))
              .map((c) => ({
                logDate: toIsoDate(c.logDate),
                energy: c.energy,
                appetite: c.appetite,
                moodOrWellness: c.wellness,
              })),
            supplementLogs: supplementLogs
              .filter((s) => inRange(s.logDate))
              .map((s) => ({
                logDate: toIsoDate(s.logDate),
                status: s.status as "TAKEN" | "SKIPPED",
              })),
            workoutSessions: workoutSessions
              .filter((w) => inRange(w.logDate))
              .map((w) => ({
                logDate: toIsoDate(w.logDate),
                category: w.category,
                durationMinutes: w.durationMinutes ?? 0,
              })),
            expenses: expenses
              .filter((e) => inRange(e.logDate))
              .map((e) => ({
                logDate: toIsoDate(e.logDate),
                amountInr: e.amountInr,
                category: e.category as ExpenseCategoryKey,
              })),
            monthlyFoodBudgetInr: budget,
            activitySummaries: activitySummaries
              .filter((a) => inRange(a.logDate))
              .map((a) => ({
                logDate: toIsoDate(a.logDate),
                steps: a.steps,
                distanceMeters: a.distanceMeters,
                activeCaloriesKcal: a.activeCaloriesKcal,
                restingHeartRateBpm: a.restingHeartRateBpm,
                spo2Pct: a.spo2Pct,
              })),
            wasteEntries: wasteEntries
              .filter((w) => inRange(w.logDate))
              .map((w) => ({
                logDate: toIsoDate(w.logDate),
                quantityDelta: w.quantityDelta,
              })),
          };
        };

        return buildAnalyticsReport(
          sliceForRange(bounds.startDate, bounds.endDate),
          sliceForRange(bounds.prevStartDate, bounds.prevEndDate)
        );
      },
      db
    );
  }

  async function resolveUserTimezone(userId: string): Promise<string> {
    const profile = await withUserDb(
      userId,
      (tx) => tx.userProfile.findUnique({ where: { userId }, select: { timezone: true } }),
      db
    );
    return profile?.timezone || DEFAULT_TIMEZONE;
  }

  // GET /api/analytics/weekly?weekStart=YYYY-MM-DD
  router.get("/analytics/weekly", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const tz = await resolveUserTimezone(userId);
      const today = getLocalDateString(new Date(), tz);
      const rawWeekStart =
        typeof req.query["weekStart"] === "string" ? req.query["weekStart"].trim() : undefined;

      if (rawWeekStart !== undefined && !isValidIsoDateString(rawWeekStart)) {
        throw new AppError(400, "INVALID_DATE", "weekStart must be YYYY-MM-DD");
      }

      const bounds = getWeeklyPeriodBounds(rawWeekStart ?? today);
      const currentWeekBounds = getWeeklyPeriodBounds(today);
      if (bounds.startDate > currentWeekBounds.startDate) {
        throw new AppError(400, "FUTURE_DATE", "Future weeks cannot be viewed.");
      }

      const report = await loadReportForBounds(userId, bounds, tz);
      res.json({ bounds, currentWeekStart: currentWeekBounds.startDate, ...report });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/analytics/monthly?month=YYYY-MM
  router.get("/analytics/monthly", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const tz = await resolveUserTimezone(userId);
      const today = getLocalDateString(new Date(), tz);
      const currentMonth = today.slice(0, 7);
      const rawMonth =
        typeof req.query["month"] === "string" ? req.query["month"].trim() : undefined;

      if (rawMonth !== undefined && !isValidMonthString(rawMonth)) {
        throw new AppError(400, "INVALID_MONTH", "month must be YYYY-MM");
      }

      const targetMonth = rawMonth ?? currentMonth;
      if (targetMonth > currentMonth) {
        throw new AppError(400, "FUTURE_DATE", "Future months cannot be viewed.");
      }

      const bounds = getMonthlyPeriodBounds(targetMonth);
      const report = await loadReportForBounds(userId, bounds, tz);
      res.json({ bounds, currentMonth, ...report });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/analytics/export?period=weekly|monthly&date=YYYY-MM-DD|YYYY-MM
  router.get("/analytics/export", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const parsed = exportQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "period and date are required", parsed.error.flatten());
      }

      const tz = await resolveUserTimezone(userId);
      const today = getLocalDateString(new Date(), tz);

      let bounds: PeriodBounds;
      if (parsed.data.period === "weekly") {
        if (!isValidIsoDateString(parsed.data.date)) {
          throw new AppError(400, "INVALID_DATE", "date must be YYYY-MM-DD for weekly export");
        }
        bounds = getWeeklyPeriodBounds(parsed.data.date);
        if (bounds.startDate > getWeeklyPeriodBounds(today).startDate) {
          throw new AppError(400, "FUTURE_DATE", "Future weeks cannot be exported.");
        }
      } else {
        if (!isValidMonthString(parsed.data.date)) {
          throw new AppError(400, "INVALID_MONTH", "date must be YYYY-MM for monthly export");
        }
        if (parsed.data.date > today.slice(0, 7)) {
          throw new AppError(400, "FUTURE_DATE", "Future months cannot be exported.");
        }
        bounds = getMonthlyPeriodBounds(parsed.data.date);
      }

      const report = await loadReportForBounds(userId, bounds, tz);
      res.json({
        exportedAt: new Date().toISOString(),
        disclaimer: "Descriptive personal summary only. Nutrient values are estimates. Not medical advice.",
        bounds,
        ...report,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
