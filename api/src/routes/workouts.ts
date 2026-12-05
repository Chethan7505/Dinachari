import type { Prisma, PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import {
  addDaysToDateString,
  DEFAULT_TIMEZONE,
  getLocalDateString,
  getMondayToSundayWeek,
  parseDateStringToUtcDate,
  validateEditableDate,
  validateViewDate,
} from "../domain/habits.js";
import {
  computeExerciseProgression,
  computeExercisePrsAndLastSession,
  computeWeeklyWorkoutSummary,
  DEFAULT_EXERCISES,
  qualifiesForStrengthHabit,
  type WorkoutCategoryKey,
  type WorkoutStatusKey,
} from "../domain/workouts.js";
import {
  generatePersonalizedWorkoutPlan,
  GUIDED_EXERCISE_BY_SLUG,
  GUIDED_EXERCISE_CATALOG,
  normalizeUserWorkoutPlan,
  TRAINER_WORKOUT_ROUTINES,
  userWorkoutPlanSchema,
  workoutPlanPreferencesSchema,
  type UserWorkoutPlan,
} from "../domain/workoutPlans.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";
import { ensureDefaultHabits } from "./dashboard.js";

const GUIDED_PLAN_TEMPLATE_NAME = "__DINACHARI_GUIDED_PLAN__";

const uuidSchema = z.string().uuid("Invalid ID");
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

const WORKOUT_CATEGORIES = [
  "STRENGTH",
  "CARDIO",
  "WALKING",
  "RUNNING",
  "CYCLING",
  "MOBILITY",
  "SPORTS",
  "OTHER",
] as const;

const createExerciseSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.enum(WORKOUT_CATEGORIES),
  muscleGroup: z.string().trim().max(60).nullable().optional(),
  equipment: z.string().trim().max(60).nullable().optional(),
  description: z.string().trim().max(300).nullable().optional(),
  instructions: z.string().trim().max(600).nullable().optional(),
  metricType: z.enum(["REPS", "DURATION", "DISTANCE"]).default("REPS"),
});

const updateExerciseSchema = createExerciseSchema.partial();

const workoutSetSchema = z.object({
  setNumber: z.number().int().min(1).max(50).optional(),
  reps: z.number().int().min(0).max(5000).nullable().optional(),
  weightKg: z.number().min(0).max(1000).nullable().optional(),
  durationSeconds: z.number().int().min(0).max(86400).nullable().optional(),
  distanceMeters: z.number().min(0).max(500000).nullable().optional(),
  isWarmup: z.boolean().default(false),
  notes: z.string().trim().max(200).nullable().optional(),
});

const workoutExerciseSchema = z.object({
  exerciseId: z.string().uuid(),
  notes: z.string().trim().max(200).nullable().optional(),
  sets: z.array(workoutSetSchema).min(1).max(30),
});

const createWorkoutSchema = z.object({
  title: z.string().trim().max(100).nullable().optional(),
  category: z.enum(WORKOUT_CATEGORIES),
  customCategory: z.string().trim().max(60).nullable().optional(),
  date: isoDateSchema.optional(),
  startedAt: z.string().datetime({ offset: true }).optional(),
  endedAt: z.string().datetime({ offset: true }).nullable().optional(),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  perceivedEffort: z.number().int().min(1).max(10).nullable().optional(),
  status: z.enum(["COMPLETED", "INCOMPLETE", "CANCELLED"]).default("COMPLETED"),
  notes: z.string().trim().max(500).nullable().optional(),
  clientRequestId: z.string().trim().min(1).max(100),
  exercises: z.array(workoutExerciseSchema).max(40).default([]),
});

const updateWorkoutSchema = createWorkoutSchema
  .omit({ clientRequestId: true })
  .partial();

const templateExerciseSchema = z.object({
  exerciseId: z.string().uuid(),
  defaultSets: z.number().int().min(1).max(20).default(3),
  defaultReps: z.number().int().min(1).max(500).nullable().optional(),
  defaultWeightKg: z.number().min(0).max(1000).nullable().optional(),
  defaultDurationSeconds: z.number().int().min(1).max(86400).nullable().optional(),
  defaultDistanceMeters: z.number().min(0).max(500000).nullable().optional(),
  notes: z.string().trim().max(200).nullable().optional(),
});

const createTemplateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.enum(WORKOUT_CATEGORIES).default("STRENGTH"),
  notes: z.string().trim().max(300).nullable().optional(),
  exercises: z.array(templateExerciseSchema).min(1).max(30),
});

const updateTemplateSchema = createTemplateSchema.partial();

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

async function getTimezoneAndToday(tx: Prisma.TransactionClient, userId: string) {
  const profile = await tx.userProfile.findUnique({
    where: { userId },
    select: { timezone: true },
  });
  const timezone = profile?.timezone || DEFAULT_TIMEZONE;
  return { timezone, today: getLocalDateString(new Date(), timezone) };
}

/**
 * Ensures the `strength_training` HabitLog derived from a WorkoutSession
 * matches its current category, status, and logDate.
 * Multiple exercises in one workout always map to ONE HabitLog.
 */
async function syncWorkoutHabitLog(
  tx: Prisma.TransactionClient,
  userId: string,
  session: { id: string; category: WorkoutCategoryKey; status: WorkoutStatusKey; logDate: Date }
) {
  await tx.habitLog.deleteMany({
    where: { userId, sourceRecordId: session.id },
  });

  if (qualifiesForStrengthHabit(session.category, session.status)) {
    await ensureDefaultHabits(tx, userId);
    await tx.habitLog.create({
      data: {
        userId,
        habitKey: "strength_training",
        logDate: session.logDate,
        quantity: 1,
        source: "SYSTEM",
        sourceRecordId: session.id,
        clientRequestId: `workout:${session.id}:${toIsoDate(session.logDate)}`,
      },
    });
  }
}

const SESSION_INCLUDE = {
  exercises: {
    include: {
      exercise: { select: { name: true, category: true, metricType: true } },
      sets: { orderBy: { setNumber: "asc" as const } },
    },
    orderBy: { sortOrder: "asc" as const },
  },
} as const;

export function createWorkoutsRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  // ── Exercises ───────────────────────────────────────────────────────────────

  router.get("/exercises", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const q = typeof req.query["q"] === "string" ? req.query["q"].trim().toLowerCase() : "";

      const exercises = await withUserDb(
        userId,
        async (tx) => {
          const rows = await tx.exercise.findMany({
            where: { isActive: true },
            orderBy: [{ isCustom: "asc" }, { name: "asc" }],
          });
          // If shared seed hasn't run yet in a fresh DB, surface default library in-memory or seed lazily
          if (rows.length === 0) {
            return DEFAULT_EXERCISES.map((ex, i) => ({
              id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
              ownerUserId: null,
              ...ex,
              instructions: null,
              isCustom: false,
              isActive: true,
            }));
          }
          return rows;
        },
        db
      );

      const filtered = q
        ? exercises.filter((e) => e.name.toLowerCase().includes(q))
        : exercises;

      res.json({ exercises: filtered });
    } catch (err) {
      next(err);
    }
  });

  router.post("/exercises", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createExerciseSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid exercise payload", body.error.flatten());
      }

      const exercise = await withUserDb(
        userId,
        (tx) =>
          tx.exercise.create({
            data: {
              ownerUserId: userId,
              name: body.data.name,
              category: body.data.category,
              muscleGroup: body.data.muscleGroup ?? null,
              equipment: body.data.equipment ?? null,
              description: body.data.description ?? null,
              instructions: body.data.instructions ?? null,
              metricType: body.data.metricType,
              isCustom: true,
              isActive: true,
            },
          }),
        db
      );

      res.status(201).json({ exercise });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/exercises/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid exercise ID");

      const body = updateExerciseSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid exercise update", body.error.flatten());
      }

      const exercise = await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.exercise.findFirst({ where: { id: id.data, isActive: true } });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Exercise not found");
          if (existing.ownerUserId !== userId) {
            throw new AppError(403, "FORBIDDEN", "Only custom exercises you created can be edited");
          }
          return tx.exercise.update({
            where: { id: id.data },
            data: body.data,
          });
        },
        db
      );
      res.json({ exercise });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/exercises/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid exercise ID");

      await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.exercise.findFirst({ where: { id: id.data, isActive: true } });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Exercise not found");
          if (existing.ownerUserId !== userId) {
            throw new AppError(403, "FORBIDDEN", "Only custom exercises you created can be deleted");
          }
          await tx.exercise.update({
            where: { id: id.data },
            data: { isActive: false },
          });
        },
        db
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ── Guided Workout Catalog, Personalized Plan & Auto-Log ────────────────────

  router.get("/public/workouts/guided-catalog", (_req, res) => {
    res.json({
      exercises: GUIDED_EXERCISE_CATALOG,
      routines: TRAINER_WORKOUT_ROUTINES,
    });
  });

  router.post("/public/workouts/preview-plan", (req, res, next) => {
    try {
      const parsed = workoutPlanPreferencesSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Invalid workout preferences",
          parsed.error.flatten()
        );
      }
      const plan = generatePersonalizedWorkoutPlan(parsed.data);
      res.json({ plan });
    } catch (err) {
      next(err);
    }
  });

  async function saveGuidedPlanRecord(
    tx: Prisma.TransactionClient,
    userId: string,
    plan: UserWorkoutPlan
  ): Promise<UserWorkoutPlan> {
    const normalized = normalizeUserWorkoutPlan(plan);
    const serialized = JSON.stringify(normalized);
    const existing = await tx.workoutTemplate.findFirst({
      where: { userId, name: GUIDED_PLAN_TEMPLATE_NAME },
      select: { id: true },
    });
    if (existing) {
      await tx.workoutTemplate.update({
        where: { id: existing.id },
        data: { notes: serialized },
      });
    } else {
      await tx.workoutTemplate.create({
        data: {
          userId,
          name: GUIDED_PLAN_TEMPLATE_NAME,
          category: "STRENGTH",
          notes: serialized,
        },
      });
    }
    return normalized;
  }

  router.get("/workouts/plan", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const plan = await withUserDb(
        userId,
        async (tx) => {
          const row = await tx.workoutTemplate.findFirst({
            where: { userId, name: GUIDED_PLAN_TEMPLATE_NAME },
            select: { notes: true },
          });
          if (!row?.notes) return null;
          try {
            const parsed = userWorkoutPlanSchema.safeParse(JSON.parse(row.notes));
            return parsed.success ? normalizeUserWorkoutPlan(parsed.data as UserWorkoutPlan) : null;
          } catch {
            return null;
          }
        },
        db
      );
      res.json({ plan });
    } catch (err) {
      next(err);
    }
  });

  router.post("/workouts/plan/generate", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const parsed = workoutPlanPreferencesSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Invalid workout preferences",
          parsed.error.flatten()
        );
      }

      const generated = generatePersonalizedWorkoutPlan(parsed.data);
      const saved = await withUserDb(
        userId,
        (tx) => saveGuidedPlanRecord(tx, userId, generated),
        db
      );
      res.status(201).json({ plan: saved });
    } catch (err) {
      next(err);
    }
  });

  router.put("/workouts/plan", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const parsed = userWorkoutPlanSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Invalid workout plan payload",
          parsed.error.flatten()
        );
      }

      const saved = await withUserDb(
        userId,
        (tx) => saveGuidedPlanRecord(tx, userId, parsed.data as UserWorkoutPlan),
        db
      );
      res.json({ plan: saved });
    } catch (err) {
      next(err);
    }
  });

  const guidedCompleteSchema = z.object({
    title: z.string().trim().min(1).max(100),
    category: z.enum(WORKOUT_CATEGORIES).default("STRENGTH"),
    date: isoDateSchema.optional(),
    startedAt: z.string().datetime({ offset: true }).optional(),
    endedAt: z.string().datetime({ offset: true }).optional(),
    durationMinutes: z.number().int().min(1).max(600),
    perceivedEffort: z.number().int().min(1).max(10).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    clientRequestId: z.string().trim().min(1).max(100),
    exercises: z
      .array(
        z.object({
          exerciseSlug: z.string().trim().max(80).optional(),
          name: z.string().trim().min(1).max(100),
          category: z.enum(WORKOUT_CATEGORIES).default("STRENGTH"),
          muscleGroup: z.string().trim().max(80).nullable().optional(),
          equipmentLabel: z.string().trim().max(80).nullable().optional(),
          metricType: z.enum(["REPS", "DURATION", "DISTANCE"]).default("REPS"),
          sets: z.array(workoutSetSchema).min(1).max(30),
        })
      )
      .max(30)
      .default([]),
  });

  router.post("/workouts/guided-complete", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = guidedCompleteSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          "Invalid guided workout completion payload",
          body.error.flatten()
        );
      }

      const result = await withUserDb(
        userId,
        async (tx) => {
          const { timezone, today } = await getTimezoneAndToday(tx, userId);

          const existing = await tx.workoutSession.findUnique({
            where: {
              userId_clientRequestId: { userId, clientRequestId: body.data.clientRequestId },
            },
            include: SESSION_INCLUDE,
          });
          if (existing && !existing.deletedAt) {
            return {
              workout: {
                ...existing,
                logDate: toIsoDate(existing.logDate),
                startedAt: existing.startedAt.toISOString(),
                endedAt: existing.endedAt ? existing.endedAt.toISOString() : null,
              },
              idempotentReplay: true,
            };
          }

          const startedAt = body.data.startedAt ? new Date(body.data.startedAt) : new Date();
          const endedAt = body.data.endedAt ? new Date(body.data.endedAt) : new Date();
          const logDateStr = body.data.date ?? getLocalDateString(startedAt, timezone);
          const editCheck = validateEditableDate(logDateStr, today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          // Resolve or auto-create Exercise records by name so guided workouts never fail with 422
          const activeExercises = await tx.exercise.findMany({
            where: { isActive: true },
            select: { id: true, name: true },
          });
          const byLowerName = new Map(
            activeExercises.map((e) => [e.name.trim().toLowerCase(), e.id])
          );

          const resolvedExercises: Array<{
            exerciseId: string;
            sets: typeof body.data.exercises[number]["sets"];
          }> = [];

          for (const ex of body.data.exercises) {
            const key = ex.name.trim().toLowerCase();
            let exId = byLowerName.get(key);
            if (!exId) {
              const spec = ex.exerciseSlug
                ? GUIDED_EXERCISE_BY_SLUG.get(ex.exerciseSlug)
                : undefined;
              const createdEx = await tx.exercise.create({
                data: {
                  ownerUserId: userId,
                  name: ex.name.trim(),
                  category: spec?.category ?? ex.category,
                  muscleGroup: spec?.muscleGroup ?? ex.muscleGroup ?? null,
                  equipment: spec?.equipmentLabel ?? ex.equipmentLabel ?? null,
                  description: spec?.benefits[0] ?? null,
                  instructions: spec ? spec.formRules.join(" ") : null,
                  metricType: spec?.metricType ?? ex.metricType,
                  isCustom: false,
                  isActive: true,
                },
                select: { id: true },
              });
              exId = createdEx.id;
              byLowerName.set(key, exId);
            }
            resolvedExercises.push({ exerciseId: exId, sets: ex.sets });
          }

          const created = await tx.workoutSession.create({
            data: {
              userId,
              title: body.data.title,
              category: body.data.category,
              logDate: parseDateStringToUtcDate(logDateStr),
              startedAt,
              endedAt,
              durationMinutes: body.data.durationMinutes,
              perceivedEffort: body.data.perceivedEffort ?? null,
              status: "COMPLETED",
              notes: body.data.notes ?? "Auto-logged via Dinachari Guided Workout Coach",
              source: "SYSTEM",
              clientRequestId: body.data.clientRequestId,
              exercises: {
                create: resolvedExercises.map((ex, idx) => ({
                  exerciseId: ex.exerciseId,
                  sortOrder: idx,
                  sets: {
                    create: ex.sets.map((st, sIdx) => ({
                      setNumber: st.setNumber ?? sIdx + 1,
                      reps: st.reps ?? null,
                      weightKg: st.weightKg ?? null,
                      durationSeconds: st.durationSeconds ?? null,
                      distanceMeters: st.distanceMeters ?? null,
                      isWarmup: st.isWarmup ?? false,
                      notes: st.notes ?? null,
                    })),
                  },
                })),
              },
            },
            include: SESSION_INCLUDE,
          });

          await syncWorkoutHabitLog(tx, userId, {
            id: created.id,
            category: created.category,
            status: created.status,
            logDate: created.logDate,
          });

          return {
            workout: {
              ...created,
              logDate: toIsoDate(created.logDate),
              startedAt: created.startedAt.toISOString(),
              endedAt: created.endedAt ? created.endedAt.toISOString() : null,
            },
            idempotentReplay: false,
          };
        },
        db
      );

      res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // ── Workouts Dashboard ──────────────────────────────────────────────────────

  router.get("/workouts/dashboard", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const requestedDate = typeof req.query["date"] === "string" ? req.query["date"] : undefined;

      const data = await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getTimezoneAndToday(tx, userId);
          const validated = validateViewDate(requestedDate, today);
          if (!validated.ok) throw new AppError(400, validated.code, validated.message);
          const date = validated.date;
          const { weekStart, weekEnd } = getMondayToSundayWeek(date);

          const [defs, sessions] = await Promise.all([
            ensureDefaultHabits(tx, userId),
            tx.workoutSession.findMany({
              where: {
                userId,
                deletedAt: null,
                logDate: {
                  gte: parseDateStringToUtcDate(addDaysToDateString(weekStart, -30)),
                  lte: parseDateStringToUtcDate(date > weekEnd ? date : weekEnd),
                },
              },
              include: SESSION_INCLUDE,
              orderBy: { startedAt: "desc" },
            }),
          ]);

          const strengthDef = defs.find((d) => d.key === "strength_training");
          const strengthTarget = strengthDef?.targetCount ?? 3;

          const weeklySummary = computeWeeklyWorkoutSummary(
            sessions.map((s) => ({
              id: s.id,
              logDate: toIsoDate(s.logDate),
              category: s.category,
              status: s.status,
              durationMinutes: s.durationMinutes,
            })),
            weekStart,
            weekEnd,
            strengthTarget
          );

          const todayWorkouts = sessions.filter((s) => toIsoDate(s.logDate) === date);

          const allCompletedForPrs = await tx.workoutSession.findMany({
            where: { userId, deletedAt: null, status: "COMPLETED" },
            include: SESSION_INCLUDE,
            orderBy: { startedAt: "desc" },
            take: 150,
          });

          const exercisePrs = computeExercisePrsAndLastSession(
            allCompletedForPrs.map((s) => ({
              id: s.id,
              logDate: toIsoDate(s.logDate),
              startedAt: s.startedAt,
              status: s.status,
              exercises: s.exercises.map((e) => ({
                exerciseId: e.exerciseId,
                exerciseName: e.exercise?.name ?? "Exercise",
                metricType: e.exercise?.metricType ?? "REPS",
                sets: e.sets,
              })),
            }))
          ).slice(0, 10);

          return {
            date,
            today,
            isEditable: validateEditableDate(date, today).ok,
            todayWorkouts: todayWorkouts.map((s) => ({
              ...s,
              logDate: toIsoDate(s.logDate),
              startedAt: s.startedAt.toISOString(),
              endedAt: s.endedAt ? s.endedAt.toISOString() : null,
            })),
            weeklySummary,
            exercisePrs,
            recentWorkouts: sessions.slice(0, 20).map((s) => ({
              ...s,
              logDate: toIsoDate(s.logDate),
              startedAt: s.startedAt.toISOString(),
              endedAt: s.endedAt ? s.endedAt.toISOString() : null,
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

  // ── Configurable weekly strength target ─────────────────────────────────────

  router.patch("/workouts/strength-target", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = z.object({ targetCount: z.number().int().min(1).max(14) }).safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Target must be between 1 and 14", body.error.flatten());
      }

      await withUserDb(
        userId,
        async (tx) => {
          await ensureDefaultHabits(tx, userId);
          await tx.habitDefinition.updateMany({
            where: { userId, key: "strength_training" },
            data: { targetCount: body.data.targetCount },
          });
        },
        db
      );

      res.json({ ok: true, targetCount: body.data.targetCount });
    } catch (err) {
      next(err);
    }
  });

  // ── Exercise progression ────────────────────────────────────────────────────

  router.get("/workouts/progression/:exerciseId", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const exerciseId = uuidSchema.safeParse(req.params["exerciseId"]);
      if (!exerciseId.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid exercise ID");

      const points = await withUserDb(
        userId,
        async (tx) => {
          const sessions = await tx.workoutSession.findMany({
            where: {
              userId,
              deletedAt: null,
              status: "COMPLETED",
              exercises: { some: { exerciseId: exerciseId.data } },
            },
            include: SESSION_INCLUDE,
            orderBy: { logDate: "asc" },
          });

          return computeExerciseProgression(
            sessions.map((s) => ({
              id: s.id,
              logDate: toIsoDate(s.logDate),
              status: s.status,
              exercises: s.exercises.map((e) => ({
                exerciseId: e.exerciseId,
                sets: e.sets,
              })),
            })),
            exerciseId.data
          );
        },
        db
      );

      res.json({ exerciseId: exerciseId.data, points });
    } catch (err) {
      next(err);
    }
  });

  // ── Per-exercise PRs & last-session hints ───────────────────────────────────

  router.get("/workouts/exercise-hints", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const hints = await withUserDb(
        userId,
        async (tx) => {
          const sessions = await tx.workoutSession.findMany({
            where: { userId, deletedAt: null, status: "COMPLETED" },
            include: SESSION_INCLUDE,
            orderBy: { startedAt: "desc" },
            take: 200,
          });
          return computeExercisePrsAndLastSession(
            sessions.map((s) => ({
              id: s.id,
              logDate: toIsoDate(s.logDate),
              startedAt: s.startedAt,
              status: s.status,
              exercises: s.exercises.map((e) => ({
                exerciseId: e.exerciseId,
                exerciseName: e.exercise?.name ?? "Exercise",
                metricType: e.exercise?.metricType ?? "REPS",
                sets: e.sets,
              })),
            }))
          );
        },
        db
      );

      const byExerciseId = Object.fromEntries(hints.map((h) => [h.exerciseId, h]));
      res.json({ hints, byExerciseId });
    } catch (err) {
      next(err);
    }
  });

  // ── Workout Sessions CRUD ───────────────────────────────────────────────────

  router.get("/workouts", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const from = typeof req.query["from"] === "string" ? req.query["from"] : undefined;
      const to = typeof req.query["to"] === "string" ? req.query["to"] : undefined;

      if (from !== undefined && !isoDateSchema.safeParse(from).success) {
        throw new AppError(400, "INVALID_DATE", "from must be YYYY-MM-DD");
      }
      if (to !== undefined && !isoDateSchema.safeParse(to).success) {
        throw new AppError(400, "INVALID_DATE", "to must be YYYY-MM-DD");
      }

      const workouts = await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getTimezoneAndToday(tx, userId);
          const fromDate = from ?? addDaysToDateString(today, -60);
          const toDate = to ?? today;

          return tx.workoutSession.findMany({
            where: {
              userId,
              deletedAt: null,
              logDate: {
                gte: parseDateStringToUtcDate(fromDate),
                lte: parseDateStringToUtcDate(toDate),
              },
            },
            include: SESSION_INCLUDE,
            orderBy: { startedAt: "desc" },
          });
        },
        db
      );

      res.json({
        workouts: workouts.map((w) => ({
          ...w,
          logDate: toIsoDate(w.logDate),
          startedAt: w.startedAt.toISOString(),
          endedAt: w.endedAt ? w.endedAt.toISOString() : null,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/workouts/:id", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid workout ID");

      const workout = await withUserDb(
        userId,
        (tx) =>
          tx.workoutSession.findFirst({
            where: { id: id.data, userId, deletedAt: null },
            include: SESSION_INCLUDE,
          }),
        db
      );
      if (!workout) throw new AppError(404, "NOT_FOUND", "Workout not found");

      res.json({
        workout: {
          ...workout,
          logDate: toIsoDate(workout.logDate),
          startedAt: workout.startedAt.toISOString(),
          endedAt: workout.endedAt ? workout.endedAt.toISOString() : null,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/workouts", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createWorkoutSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid workout payload", body.error.flatten());
      }

      const result = await withUserDb(
        userId,
        async (tx) => {
          const { timezone, today } = await getTimezoneAndToday(tx, userId);

          const existing = await tx.workoutSession.findUnique({
            where: {
              userId_clientRequestId: { userId, clientRequestId: body.data.clientRequestId },
            },
            include: SESSION_INCLUDE,
          });
          if (existing) {
            if (!existing.deletedAt) {
              return {
                workout: {
                  ...existing,
                  logDate: toIsoDate(existing.logDate),
                  startedAt: existing.startedAt.toISOString(),
                  endedAt: existing.endedAt ? existing.endedAt.toISOString() : null,
                },
                idempotentReplay: true,
              };
            }
            throw new AppError(
              409,
              "IDEMPOTENT_DELETED",
              "This request ID belongs to a previously deleted workout"
            );
          }

          const startedAt = body.data.startedAt ? new Date(body.data.startedAt) : new Date();
          const logDateStr = body.data.date ?? getLocalDateString(startedAt, timezone);
          const editCheck = validateEditableDate(logDateStr, today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          const exIdMap = new Map<string, string>();
          if (body.data.exercises.length > 0) {
            const exIds = [...new Set(body.data.exercises.map((e) => e.exerciseId))];
            const foundEx = await tx.exercise.findMany({
              where: { id: { in: exIds }, isActive: true },
              select: { id: true },
            });
            for (const e of foundEx) {
              exIdMap.set(e.id, e.id);
            }

            for (const eid of exIds) {
              if (exIdMap.has(eid)) continue;

              // Resolve fallback unseeded default exercise IDs (00000000-0000-4000-8000-000000000001..N)
              const fallbackMatch = /^00000000-0000-4000-8000-(\d{12})$/.exec(eid);
              if (fallbackMatch) {
                const idx = Number(fallbackMatch[1]) - 1;
                const defEx = DEFAULT_EXERCISES[idx];
                if (defEx) {
                  const existingByName = await tx.exercise.findFirst({
                    where: { name: defEx.name, isActive: true },
                    select: { id: true },
                  });
                  if (existingByName) {
                    exIdMap.set(eid, existingByName.id);
                    continue;
                  }
                  const createdEx = await tx.exercise.create({
                    data: {
                      ownerUserId: userId,
                      name: defEx.name,
                      category: defEx.category,
                      muscleGroup: defEx.muscleGroup,
                      equipment: defEx.equipment,
                      description: defEx.description,
                      metricType: defEx.metricType,
                      isCustom: false,
                      isActive: true,
                    },
                    select: { id: true },
                  });
                  exIdMap.set(eid, createdEx.id);
                  continue;
                }
              }

              throw new AppError(422, "EXERCISE_NOT_FOUND", `Exercise ${eid} not found`);
            }
          }

          const created = await tx.workoutSession.create({
            data: {
              userId,
              title: body.data.title ?? null,
              category: body.data.category,
              customCategory: body.data.customCategory ?? null,
              logDate: parseDateStringToUtcDate(logDateStr),
              startedAt,
              endedAt: body.data.endedAt ? new Date(body.data.endedAt) : null,
              durationMinutes: body.data.durationMinutes ?? null,
              perceivedEffort: body.data.perceivedEffort ?? null,
              status: body.data.status,
              notes: body.data.notes ?? null,
              source: "MANUAL",
              clientRequestId: body.data.clientRequestId,
              exercises: {
                create: body.data.exercises.map((ex, idx) => ({
                  exerciseId: exIdMap.get(ex.exerciseId) ?? ex.exerciseId,
                  sortOrder: idx,
                  notes: ex.notes ?? null,
                  sets: {
                    create: ex.sets.map((st, sIdx) => ({
                      setNumber: st.setNumber ?? sIdx + 1,
                      reps: st.reps ?? null,
                      weightKg: st.weightKg ?? null,
                      durationSeconds: st.durationSeconds ?? null,
                      distanceMeters: st.distanceMeters ?? null,
                      isWarmup: st.isWarmup,
                      notes: st.notes ?? null,
                    })),
                  },
                })),
              },
            },
            include: SESSION_INCLUDE,
          });

          await syncWorkoutHabitLog(tx, userId, {
            id: created.id,
            category: created.category,
            status: created.status,
            logDate: created.logDate,
          });

          return {
            workout: {
              ...created,
              logDate: toIsoDate(created.logDate),
              startedAt: created.startedAt.toISOString(),
              endedAt: created.endedAt ? created.endedAt.toISOString() : null,
            },
            idempotentReplay: false,
          };
        },
        db
      );

      res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.patch("/workouts/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid workout ID");

      const body = updateWorkoutSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid workout update", body.error.flatten());
      }

      const updated = await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getTimezoneAndToday(tx, userId);
          const existing = await tx.workoutSession.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Workout not found");

          const editCheck = validateEditableDate(toIsoDate(existing.logDate), today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          if (body.data.exercises !== undefined) {
            await tx.workoutExercise.deleteMany({ where: { sessionId: id.data } });
            for (let idx = 0; idx < body.data.exercises.length; idx++) {
              const ex = body.data.exercises[idx]!;
              await tx.workoutExercise.create({
                data: {
                  sessionId: id.data,
                  exerciseId: ex.exerciseId,
                  sortOrder: idx,
                  notes: ex.notes ?? null,
                  sets: {
                    create: ex.sets.map((st, sIdx) => ({
                      setNumber: st.setNumber ?? sIdx + 1,
                      reps: st.reps ?? null,
                      weightKg: st.weightKg ?? null,
                      durationSeconds: st.durationSeconds ?? null,
                      distanceMeters: st.distanceMeters ?? null,
                      isWarmup: st.isWarmup,
                      notes: st.notes ?? null,
                    })),
                  },
                },
              });
            }
          }

          const nextDate = body.data.date ? parseDateStringToUtcDate(body.data.date) : existing.logDate;
          if (body.data.date) {
            const nextEditCheck = validateEditableDate(body.data.date, today);
            if (!nextEditCheck.ok) throw new AppError(400, nextEditCheck.code, nextEditCheck.message);
          }

          const saved = await tx.workoutSession.update({
            where: { id: id.data },
            data: {
              title: body.data.title,
              category: body.data.category,
              customCategory: body.data.customCategory,
              logDate: nextDate,
              durationMinutes: body.data.durationMinutes,
              perceivedEffort: body.data.perceivedEffort,
              status: body.data.status,
              notes: body.data.notes,
            },
            include: SESSION_INCLUDE,
          });

          await syncWorkoutHabitLog(tx, userId, {
            id: saved.id,
            category: saved.category,
            status: saved.status,
            logDate: saved.logDate,
          });

          return saved;
        },
        db
      );

      res.json({
        workout: {
          ...updated,
          logDate: toIsoDate(updated.logDate),
          startedAt: updated.startedAt.toISOString(),
          endedAt: updated.endedAt ? updated.endedAt.toISOString() : null,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/workouts/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid workout ID");

      await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getTimezoneAndToday(tx, userId);
          const existing = await tx.workoutSession.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Workout not found");

          const editCheck = validateEditableDate(toIsoDate(existing.logDate), today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          await tx.habitLog.deleteMany({ where: { userId, sourceRecordId: id.data } });
          await tx.workoutSession.update({
            where: { id: id.data },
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

  // ── Workout Templates ───────────────────────────────────────────────────────

  router.get("/workout-templates", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const templates = await withUserDb(
        userId,
        (tx) =>
          tx.workoutTemplate.findMany({
            where: { userId, name: { not: GUIDED_PLAN_TEMPLATE_NAME } },
            include: {
              exercises: {
                include: { exercise: { select: { name: true, category: true, metricType: true } } },
                orderBy: { sortOrder: "asc" },
              },
            },
            orderBy: { name: "asc" },
          }),
        db
      );
      res.json({ templates });
    } catch (err) {
      next(err);
    }
  });

  router.post("/workout-templates", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createTemplateSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid template payload", body.error.flatten());
      }

      const template = await withUserDb(
        userId,
        (tx) =>
          tx.workoutTemplate.create({
            data: {
              userId,
              name: body.data.name,
              category: body.data.category,
              notes: body.data.notes ?? null,
              exercises: {
                create: body.data.exercises.map((ex, idx) => ({
                  exerciseId: ex.exerciseId,
                  sortOrder: idx,
                  defaultSets: ex.defaultSets,
                  defaultReps: ex.defaultReps ?? null,
                  defaultWeightKg: ex.defaultWeightKg ?? null,
                  defaultDurationSeconds: ex.defaultDurationSeconds ?? null,
                  defaultDistanceMeters: ex.defaultDistanceMeters ?? null,
                  notes: ex.notes ?? null,
                })),
              },
            },
            include: {
              exercises: {
                include: { exercise: { select: { name: true, category: true, metricType: true } } },
                orderBy: { sortOrder: "asc" },
              },
            },
          }),
        db
      );

      res.status(201).json({ template });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/workout-templates/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid template ID");

      const body = updateTemplateSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid template update", body.error.flatten());
      }

      const template = await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.workoutTemplate.findFirst({ where: { id: id.data, userId } });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Template not found");

          if (body.data.exercises !== undefined) {
            await tx.workoutTemplateExercise.deleteMany({ where: { templateId: id.data } });
            await tx.workoutTemplateExercise.createMany({
              data: body.data.exercises.map((ex, idx) => ({
                templateId: id.data,
                exerciseId: ex.exerciseId,
                sortOrder: idx,
                defaultSets: ex.defaultSets,
                defaultReps: ex.defaultReps ?? null,
                defaultWeightKg: ex.defaultWeightKg ?? null,
                defaultDurationSeconds: ex.defaultDurationSeconds ?? null,
                defaultDistanceMeters: ex.defaultDistanceMeters ?? null,
                notes: ex.notes ?? null,
              })),
            });
          }

          return tx.workoutTemplate.update({
            where: { id: id.data },
            data: {
              name: body.data.name,
              category: body.data.category,
              notes: body.data.notes,
            },
            include: {
              exercises: {
                include: { exercise: { select: { name: true, category: true, metricType: true } } },
                orderBy: { sortOrder: "asc" },
              },
            },
          });
        },
        db
      );

      res.json({ template });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/workout-templates/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid template ID");

      await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.workoutTemplate.findFirst({ where: { id: id.data, userId } });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Template not found");
          await tx.workoutTemplate.delete({ where: { id: id.data } });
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
