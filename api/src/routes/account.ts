import type { PrismaClient } from "@prisma/client";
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
