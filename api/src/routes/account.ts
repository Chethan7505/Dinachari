import crypto from "node:crypto";
import type { ExpenseCategory, FoodCategory, PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth, SESSION_COOKIE_NAME } from "../middleware/auth.js";
import { createCsrfMiddleware, CSRF_COOKIE_NAME } from "../middleware/csrf.js";

const deleteAccountSchema = z.object({
  confirmText: z.literal("DELETE", {
    errorMap: () => ({ message: 'Type "DELETE" to confirm account deletion' }),
  }),
});

const backupRestoreSchema = z.object({
  mode: z.enum(["preview", "restore"]).default("preview"),
  backup: z.object({
    exportedAt: z.string().optional(),
    weightEntries: z
      .array(
        z.object({
          logDate: z.string(),
          measuredAt: z.string(),
          weightKg: z.number().min(20).max(350),
          notes: z.string().max(300).nullable().optional(),
        })
      )
      .max(1000)
      .optional(),
    sleepEntries: z
      .array(
        z.object({
          logDate: z.string(),
          sleepStart: z.string(),
          wakeAt: z.string(),
          durationMinutes: z.number().int().min(1).max(1440),
          notes: z.string().max(300).nullable().optional(),
        })
      )
      .max(1000)
      .optional(),
    outdoorEntries: z
      .array(
        z.object({
          logDate: z.string(),
          minutes: z.number().int().min(1).max(1440),
          notes: z.string().max(300).nullable().optional(),
        })
      )
      .max(1000)
      .optional(),
    dailyCheckins: z
      .array(
        z.object({
          logDate: z.string(),
          energy: z.number().int().min(1).max(5).nullable().optional(),
          appetite: z.number().int().min(1).max(5).nullable().optional(),
          wellness: z.number().int().min(1).max(5).nullable().optional(),
          notes: z.string().max(500).nullable().optional(),
        })
      )
      .max(1000)
      .optional(),
    hydrationEntries: z
      .array(
        z.object({
          logDate: z.string(),
          amountMl: z.number().int().min(10).max(5000),
          clientRequestId: z.string().max(120).nullable().optional(),
        })
      )
      .max(2000)
      .optional(),
    expenseEntries: z
      .array(
        z.object({
          logDate: z.string(),
          amountInr: z.number().min(0.01).max(1000000),
          category: z.string().max(40),
          itemName: z.string().max(160).nullable().optional(),
          vendor: z.string().max(120).nullable().optional(),
          notes: z.string().max(300).nullable().optional(),
        })
      )
      .max(2000)
      .optional(),
    groceryListItems: z
      .array(
        z.object({
          name: z.string().min(1).max(140),
          quantity: z.number().min(0.01).max(100000),
          unit: z.string().min(1).max(30),
          category: z.string().max(40).optional(),
          status: z.enum(["PENDING", "PURCHASED", "DISMISSED"]).optional(),
        })
      )
      .max(1000)
      .optional(),
  }),
});

const VALID_EXPENSE_CATEGORIES = new Set<ExpenseCategory>([
  "GROCERIES",
  "PG_MESS",
  "EATING_OUT",
  "SUPPLEMENTS",
  "PROTEIN_STAPLES",
  "FRUITS_VEG",
  "DAIRY",
  "OTHER",
]);

const VALID_FOOD_CATEGORIES = new Set<FoodCategory>([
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

function normalizeIsoDateOnly(raw: string): Date | null {
  const iso = raw.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function createAccountRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  // GET /api/account/export — Full RLS-scoped JSON export (no session hashes or other users)
  router.get("/account/export", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const exportPayload = await withUserDb(
        userId,
        async (tx) => {
          const [
            profile,
            bodyMetrics,
            targets,
            habitDefinitions,
            habitLogs,
            hydrationEntries,
            customFoods,
            meals,
            mealTemplates,
            weightEntries,
            bodyMeasurements,
            sleepEntries,
            outdoorEntries,
            dailyCheckins,
            supplements,
            supplementSchedules,
            supplementIntakes,
            customExercises,
            workoutSessions,
            workoutTemplates,
            notificationPreference,
            reminderSchedules,
            dailyReviews,
            inventoryItems,
            groceryListItems,
            expenseEntries,
            dailyActivitySummaries,
            wearableImportBatches,
            aiUsageLogs,
          ] = await Promise.all([
            tx.userProfile.findUnique({ where: { userId } }),
            tx.bodyMetric.findMany({ where: { userId } }),
            tx.nutritionTarget.findMany({ where: { userId } }),
            tx.habitDefinition.findMany({ where: { userId } }),
            tx.habitLog.findMany({ where: { userId } }),
            tx.hydrationEntry.findMany({ where: { userId } }),
            tx.food.findMany({
              where: { ownerUserId: userId },
              include: { nutrients: true, servings: true },
            }),
            tx.meal.findMany({ where: { userId }, include: { items: true } }),
            tx.mealTemplate.findMany({ where: { userId }, include: { items: true } }),
            tx.weightEntry.findMany({ where: { userId } }),
            tx.bodyMeasurement.findMany({ where: { userId } }),
            tx.sleepEntry.findMany({ where: { userId } }),
            tx.outdoorEntry.findMany({ where: { userId } }),
            tx.dailyCheckin.findMany({ where: { userId } }),
            tx.supplement.findMany({ where: { userId } }),
            tx.supplementSchedule.findMany({ where: { userId } }),
            tx.supplementIntake.findMany({ where: { userId } }),
            tx.exercise.findMany({ where: { ownerUserId: userId } }),
            tx.workoutSession.findMany({
              where: { userId },
              include: { exercises: { include: { sets: true } } },
            }),
            tx.workoutTemplate.findMany({ where: { userId }, include: { exercises: true } }),
            tx.notificationPreference.findUnique({ where: { userId } }),
            tx.reminderSchedule.findMany({ where: { userId } }),
            tx.dailyReview.findMany({ where: { userId } }),
            tx.inventoryItem.findMany({
              where: { userId },
              include: { ledgerEntries: true },
            }),
            tx.groceryListItem.findMany({ where: { userId } }),
            tx.expenseEntry.findMany({ where: { userId } }),
            tx.dailyActivitySummary.findMany({ where: { userId } }),
            tx.wearableImportBatch.findMany({ where: { userId } }),
            tx.aiUsageLog.findMany({ where: { userId } }),
          ]);

          return {
            exportedAt: new Date().toISOString(),
            account: {
              id: req.auth!.user.id,
              email: req.auth!.user.email,
              name: req.auth!.user.name,
            },
            profile,
            bodyMetrics,
            targets,
            habitDefinitions,
            habitLogs,
            hydrationEntries,
            customFoods,
            meals,
            mealTemplates,
            weightEntries,
            bodyMeasurements,
            sleepEntries,
            outdoorEntries,
            dailyCheckins,
            supplements,
            supplementSchedules,
            supplementIntakes,
            customExercises,
            workoutSessions,
            workoutTemplates,
            notificationPreference,
            reminderSchedules,
            dailyReviews,
            inventoryItems,
            groceryListItems,
            expenseEntries,
            dailyActivitySummaries,
            wearableImportBatches,
            aiUsageLogs,
          };
        },
        db
      );

      const dateStr = new Date().toISOString().slice(0, 10);
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="dinachari-export-${dateStr}.json"`
      );
      res.json(exportPayload);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/account/restore — Schema-validated backup preview & safe idempotent merge
  router.post("/account/restore", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const parsed = backupRestoreSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "INVALID_BACKUP",
          "Backup file does not match Dinachari JSON export schema.",
          parsed.error.flatten()
        );
      }

      const { mode, backup } = parsed.data;
      const summary = {
        weightEntries: backup.weightEntries?.length ?? 0,
        sleepEntries: backup.sleepEntries?.length ?? 0,
        outdoorEntries: backup.outdoorEntries?.length ?? 0,
        dailyCheckins: backup.dailyCheckins?.length ?? 0,
        hydrationEntries: backup.hydrationEntries?.length ?? 0,
        expenseEntries: backup.expenseEntries?.length ?? 0,
        groceryListItems: backup.groceryListItems?.length ?? 0,
      };
      const totalItems = Object.values(summary).reduce((a, b) => a + b, 0);

      if (mode === "preview") {
        res.json({
          ok: true,
          mode: "preview",
          exportedAt: backup.exportedAt ?? null,
          counts: summary,
          totalItems,
        });
        return;
      }

      const userId = req.auth!.user.id;
      const result = await withUserDb(
        userId,
        async (tx) => {
          const [
            existingWeights,
            existingSleeps,
            existingOutdoors,
            existingCheckins,
            existingHydrations,
            existingExpenses,
            existingGroceries,
          ] = await Promise.all([
            tx.weightEntry.findMany({
              where: { userId, deletedAt: null },
              select: { logDate: true, weightKg: true },
            }),
            tx.sleepEntry.findMany({
              where: { userId, deletedAt: null },
              select: { sleepStart: true, wakeAt: true },
            }),
            tx.outdoorEntry.findMany({
              where: { userId, deletedAt: null },
              select: { logDate: true, minutes: true },
            }),
            tx.dailyCheckin.findMany({
              where: { userId },
              select: { logDate: true },
            }),
            tx.hydrationEntry.findMany({
              where: { userId },
              select: { logDate: true, amountMl: true, clientRequestId: true },
            }),
            tx.expenseEntry.findMany({
              where: { userId, deletedAt: null },
              select: { logDate: true, amountInr: true, itemName: true },
            }),
            tx.groceryListItem.findMany({
              where: { userId },
              select: { name: true, status: true },
            }),
          ]);

          const restored = {
            weightEntries: 0,
            sleepEntries: 0,
            outdoorEntries: 0,
            dailyCheckins: 0,
            hydrationEntries: 0,
            expenseEntries: 0,
            groceryListItems: 0,
          };
          const skipped = { ...restored };

          const weightKeys = new Set(
            existingWeights.map((w) => `${w.logDate.toISOString().slice(0, 10)}:${w.weightKg}`)
          );
          for (const w of backup.weightEntries ?? []) {
            const logDate = normalizeIsoDateOnly(w.logDate);
            const measuredAt = new Date(w.measuredAt);
            if (!logDate || Number.isNaN(measuredAt.getTime())) {
              skipped.weightEntries += 1;
              continue;
            }
            const key = `${logDate.toISOString().slice(0, 10)}:${w.weightKg}`;
            if (weightKeys.has(key)) {
              skipped.weightEntries += 1;
              continue;
            }
            weightKeys.add(key);
            await tx.weightEntry.create({
              data: {
                userId,
                logDate,
                measuredAt,
                weightKg: w.weightKg,
                notes: w.notes ?? null,
                clientRequestId: `restore-weight-${crypto.randomUUID()}`,
              },
            });
            restored.weightEntries += 1;
          }

          const sleepKeys = new Set(
            existingSleeps.map((s) => `${s.sleepStart.toISOString()}..${s.wakeAt.toISOString()}`)
          );
          for (const s of backup.sleepEntries ?? []) {
            const logDate = normalizeIsoDateOnly(s.logDate);
            const sleepStart = new Date(s.sleepStart);
            const wakeAt = new Date(s.wakeAt);
            if (
              !logDate ||
              Number.isNaN(sleepStart.getTime()) ||
              Number.isNaN(wakeAt.getTime()) ||
              wakeAt.getTime() <= sleepStart.getTime()
            ) {
              skipped.sleepEntries += 1;
              continue;
            }
            const key = `${sleepStart.toISOString()}..${wakeAt.toISOString()}`;
            if (sleepKeys.has(key)) {
              skipped.sleepEntries += 1;
              continue;
            }
            sleepKeys.add(key);
            await tx.sleepEntry.create({
              data: {
                userId,
                logDate,
                sleepStart,
                wakeAt,
                durationMinutes: s.durationMinutes,
                notes: s.notes ?? null,
                clientRequestId: `restore-sleep-${crypto.randomUUID()}`,
              },
            });
            restored.sleepEntries += 1;
          }

          const outdoorKeys = new Set(
            existingOutdoors.map((o) => `${o.logDate.toISOString().slice(0, 10)}:${o.minutes}`)
          );
          for (const o of backup.outdoorEntries ?? []) {
            const logDate = normalizeIsoDateOnly(o.logDate);
            if (!logDate) {
              skipped.outdoorEntries += 1;
              continue;
            }
            const key = `${logDate.toISOString().slice(0, 10)}:${o.minutes}`;
            if (outdoorKeys.has(key)) {
              skipped.outdoorEntries += 1;
              continue;
            }
            outdoorKeys.add(key);
            await tx.outdoorEntry.create({
              data: {
                userId,
                logDate,
                minutes: o.minutes,
                notes: o.notes ?? null,
                clientRequestId: `restore-outdoor-${crypto.randomUUID()}`,
              },
            });
            restored.outdoorEntries += 1;
          }

          const checkinDates = new Set(
            existingCheckins.map((c) => c.logDate.toISOString().slice(0, 10))
          );
          for (const c of backup.dailyCheckins ?? []) {
            const logDate = normalizeIsoDateOnly(c.logDate);
            if (!logDate) {
              skipped.dailyCheckins += 1;
              continue;
            }
            const key = logDate.toISOString().slice(0, 10);
            if (checkinDates.has(key)) {
              skipped.dailyCheckins += 1;
              continue;
            }
            checkinDates.add(key);
            await tx.dailyCheckin.create({
              data: {
                userId,
                logDate,
                energy: c.energy ?? 3,
                appetite: c.appetite ?? 3,
                wellness: c.wellness ?? 3,
                notes: c.notes ?? null,
              },
            });
            restored.dailyCheckins += 1;
          }

          const hydrationReqIds = new Set(
            existingHydrations
              .map((h) => h.clientRequestId)
              .filter((id): id is string => Boolean(id))
          );
          const hydrationDateAmt = new Set(
            existingHydrations.map((h) => `${h.logDate.toISOString().slice(0, 10)}:${h.amountMl}`)
          );
          for (const h of backup.hydrationEntries ?? []) {
            const logDate = normalizeIsoDateOnly(h.logDate);
            if (!logDate) {
              skipped.hydrationEntries += 1;
              continue;
            }
            const dateAmtKey = `${logDate.toISOString().slice(0, 10)}:${h.amountMl}`;
            if (
              (h.clientRequestId && hydrationReqIds.has(h.clientRequestId)) ||
              hydrationDateAmt.has(dateAmtKey)
            ) {
              skipped.hydrationEntries += 1;
              continue;
            }
            if (h.clientRequestId) hydrationReqIds.add(h.clientRequestId);
            hydrationDateAmt.add(dateAmtKey);
            await tx.hydrationEntry.create({
              data: {
                userId,
                logDate,
                amountMl: h.amountMl,
                clientRequestId: h.clientRequestId ?? `restore-hydration-${crypto.randomUUID()}`,
              },
            });
            restored.hydrationEntries += 1;
          }

          const expenseKeys = new Set(
            existingExpenses.map(
              (e) => `${e.logDate.toISOString().slice(0, 10)}:${e.amountInr}:${e.itemName ?? ""}`
            )
          );
          for (const e of backup.expenseEntries ?? []) {
            const logDate = normalizeIsoDateOnly(e.logDate);
            if (!logDate) {
              skipped.expenseEntries += 1;
              continue;
            }
            const key = `${logDate.toISOString().slice(0, 10)}:${e.amountInr}:${e.itemName ?? ""}`;
            if (expenseKeys.has(key)) {
              skipped.expenseEntries += 1;
              continue;
            }
            expenseKeys.add(key);
            const normalizedCat = e.category === "GROCERY" ? "GROCERIES" : e.category;
            const category: ExpenseCategory = VALID_EXPENSE_CATEGORIES.has(
              normalizedCat as ExpenseCategory
            )
              ? (normalizedCat as ExpenseCategory)
              : "OTHER";
            await tx.expenseEntry.create({
              data: {
                userId,
                logDate,
                amountInr: e.amountInr,
                category,
                itemName: (e.itemName ?? "").trim() || "Restored item",
                vendor: e.vendor ?? null,
                notes: e.notes ?? null,
                clientRequestId: `restore-expense-${crypto.randomUUID()}`,
              },
            });
            restored.expenseEntries += 1;
          }

          const groceryKeys = new Set(
            existingGroceries.map((g) => `${g.name.trim().toLowerCase()}:${g.status}`)
          );
          for (const g of backup.groceryListItems ?? []) {
            const status = g.status ?? "PENDING";
            const key = `${g.name.trim().toLowerCase()}:${status}`;
            if (groceryKeys.has(key)) {
              skipped.groceryListItems += 1;
              continue;
            }
            groceryKeys.add(key);
            const foodCategory: FoodCategory = VALID_FOOD_CATEGORIES.has(
              (g.category ?? "") as FoodCategory
            )
              ? (g.category as FoodCategory)
              : "OTHER";
            await tx.groceryListItem.create({
              data: {
                userId,
                name: g.name.trim(),
                quantity: g.quantity,
                unit: g.unit.trim(),
                category: foodCategory,
                status,
                clientRequestId: `restore-grocery-${crypto.randomUUID()}`,
              },
            });
            restored.groceryListItems += 1;
          }

          return { restored, skipped };
        },
        db
      );

      const totalRestored = Object.values(result.restored).reduce((a, b) => a + b, 0);
      const totalSkipped = Object.values(result.skipped).reduce((a, b) => a + b, 0);
      res.json({
        ok: true,
        mode: "restore",
        restored: result.restored,
        skipped: result.skipped,
        totalRestored,
        totalSkipped,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/account/cleanup — Granular data retention controls (P20)
  const cleanupSchema = z.object({
    target: z.enum(["wearable_imports", "notification_logs", "ai_usage_logs"]),
  });

  router.post("/account/cleanup", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const parsed = cleanupSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Select a valid cleanup target");
      }

      const userId = req.auth!.user.id;
      const target = parsed.data.target;
      const deletedCount = await withUserDb(
        userId,
        async (tx) => {
          if (target === "wearable_imports") {
            const resDel = await tx.wearableImportBatch.deleteMany({ where: { userId } });
            return resDel.count;
          }
          if (target === "notification_logs") {
            const resDel = await tx.notificationDelivery.deleteMany({ where: { userId } });
            return resDel.count;
          }
          const resDel = await tx.aiUsageLog.deleteMany({ where: { userId } });
          return resDel.count;
        },
        db
      );

      res.json({ ok: true, target, deletedCount });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/account — Explicit confirmation required; cascades all user data cleanly
  router.delete("/account", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const parsed = deleteAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "CONFIRMATION_REQUIRED",
          'Please type "DELETE" to confirm account deletion.'
        );
      }

      const userId = req.auth!.user.id;
      await withUserDb(
        userId,
        async (tx) => {
          // Remove Restrict-FK child tables before User -> Food/Exercise cascade
          await tx.meal.deleteMany({ where: { userId } });
          await tx.mealTemplate.deleteMany({ where: { userId } });
          await tx.workoutSession.deleteMany({ where: { userId } });
          await tx.workoutTemplate.deleteMany({ where: { userId } });
          await tx.user.delete({ where: { id: userId } });
        },
        db
      );

      res.clearCookie(SESSION_COOKIE_NAME, { path: "/" });
      res.clearCookie(CSRF_COOKIE_NAME, { path: "/" });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
