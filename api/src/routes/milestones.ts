import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import { evaluateMilestones, suggestWeightCheckpoints } from "../domain/milestones.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

const uuidSchema = z.string().uuid();

const createMilestoneSchema = z.object({
  kind: z.enum(["WEIGHT", "STRENGTH"]),
  title: z.string().trim().min(2).max(120),
  exerciseId: z.string().uuid().nullable().optional(),
  targetValue: z.number().positive().max(10000),
  unit: z.string().trim().min(1).max(20).default("kg"),
  startValue: z.number().min(0).max(10000).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

const updateMilestoneSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  targetValue: z.number().positive().max(10000).optional(),
  unit: z.string().trim().min(1).max(20).optional(),
  achieved: z.boolean().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

export function createMilestonesRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  // GET /api/milestones — List evaluated weight & strength milestones + gentle suggestions
  router.get("/milestones", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const payload = await withUserDb(
        userId,
        async (tx) => {
          const [milestones, weights, sessions, profile, targetWeightRow] = await Promise.all([
            tx.milestone.findMany({
              where: { userId, deletedAt: null },
              include: { exercise: { select: { id: true, name: true } } },
              orderBy: [{ achievedAt: "asc" }, { createdAt: "desc" }],
            }),
            tx.weightEntry.findMany({
              where: { userId, deletedAt: null },
              orderBy: { logDate: "asc" },
              take: 60,
            }),
            tx.workoutSession.findMany({
              where: { userId, deletedAt: null, status: "COMPLETED" },
              include: {
                exercises: {
                  include: { sets: true },
                },
              },
              orderBy: { logDate: "desc" },
              take: 90,
            }),
            tx.userProfile.findUnique({
              where: { userId },
              select: { goalDirection: true, specialisedNeedsFlag: true },
            }),
            tx.nutritionTarget.findFirst({
              where: { userId, key: "WEIGHT_KG" },
              orderBy: { effectiveFrom: "desc" },
            }),
          ]);

          const latestWeightRow = weights[weights.length - 1] ?? null;
          const latestWeightKg = latestWeightRow ? latestWeightRow.weightKg : null;
          let rolling7DayWeightKg: number | null = null;
          if (latestWeightRow) {
            const cutoffMs = latestWeightRow.logDate.getTime() - 6 * 86_400_000;
            const windowRows = weights.filter((w) => w.logDate.getTime() >= cutoffMs);
            if (windowRows.length > 0) {
              const avg = windowRows.reduce((s, w) => s + w.weightKg, 0) / windowRows.length;
              rolling7DayWeightKg = Math.round(avg * 10) / 10;
            }
          }

          const exerciseBestById = new Map<
            string,
            { bestWeightKg: number | null; bestReps: number | null }
          >();
          for (const session of sessions) {
            for (const ex of session.exercises) {
              const prev = exerciseBestById.get(ex.exerciseId) ?? {
                bestWeightKg: null,
                bestReps: null,
              };
              for (const set of ex.sets) {
                if (set.isWarmup) continue;
                if (set.weightKg != null && (prev.bestWeightKg === null || set.weightKg > prev.bestWeightKg)) {
                  prev.bestWeightKg = set.weightKg;
                }
                if (set.reps != null && (prev.bestReps === null || set.reps > prev.bestReps)) {
                  prev.bestReps = set.reps;
                }
              }
              exerciseBestById.set(ex.exerciseId, prev);
            }
          }

          const evaluated = evaluateMilestones({
            milestones: milestones.map((m) => ({
              id: m.id,
              kind: m.kind,
              title: m.title,
              exerciseId: m.exerciseId,
              exerciseName: m.exercise?.name ?? null,
              targetValue: m.targetValue,
              unit: m.unit,
              startValue: m.startValue,
              achievedAt: m.achievedAt ? m.achievedAt.toISOString() : null,
              notes: m.notes,
              createdAt: m.createdAt.toISOString(),
            })),
            rolling7DayWeightKg,
            latestWeightKg,
            exerciseBestById,
          });

          const suggestions = suggestWeightCheckpoints({
            rolling7DayWeightKg,
            targetWeightKg: targetWeightRow?.value ?? null,
            goalDirection: profile?.goalDirection ?? null,
            specialisedNeedsFlag: Boolean(profile?.specialisedNeedsFlag),
          });

          return {
            milestones: evaluated,
            rolling7DayWeightKg,
            suggestions,
          };
        },
        db
      );

      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/milestones — Create a new gentle weight or strength milestone
  router.post("/milestones", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const parsed = createMilestoneSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid milestone details", parsed.error.flatten());
      }

      const userId = req.auth!.user.id;
      const data = parsed.data;
      const milestone = await withUserDb(
        userId,
        async (tx) => {
          if (data.exerciseId) {
            const ex = await tx.exercise.findFirst({
              where: {
                id: data.exerciseId,
                OR: [{ ownerUserId: null }, { ownerUserId: userId }],
              },
            });
            if (!ex) {
              throw new AppError(404, "NOT_FOUND", "Selected exercise not found");
            }
          }
          return tx.milestone.create({
            data: {
              userId,
              kind: data.kind,
              title: data.title,
              exerciseId: data.kind === "STRENGTH" ? (data.exerciseId ?? null) : null,
              targetValue: data.targetValue,
              unit: data.unit,
              startValue: data.startValue ?? null,
              notes: data.notes ?? null,
            },
            include: { exercise: { select: { id: true, name: true } } },
          });
        },
        db
      );

      res.status(201).json({ milestone });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/milestones/:id — Update title/target or toggle achieved state
  router.patch("/milestones/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid milestone ID");

      const parsed = updateMilestoneSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid milestone update", parsed.error.flatten());
      }

      const userId = req.auth!.user.id;
      const milestone = await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.milestone.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Milestone not found");

          return tx.milestone.update({
            where: { id: existing.id },
            data: {
              ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
              ...(parsed.data.targetValue !== undefined ? { targetValue: parsed.data.targetValue } : {}),
              ...(parsed.data.unit !== undefined ? { unit: parsed.data.unit } : {}),
              ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
              ...(parsed.data.achieved !== undefined
                ? { achievedAt: parsed.data.achieved ? new Date() : null }
                : {}),
            },
            include: { exercise: { select: { id: true, name: true } } },
          });
        },
        db
      );

      res.json({ milestone });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/milestones/:id — Soft-delete a milestone
  router.delete("/milestones/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid milestone ID");

      const userId = req.auth!.user.id;
      await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.milestone.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Milestone not found");
          await tx.milestone.update({
            where: { id: existing.id },
            data: { deletedAt: new Date() },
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
