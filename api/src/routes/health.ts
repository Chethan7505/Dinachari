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
  computeGentleWeightCheckpoints,
  computeOutdoorWeeklyTotal,
  computeSleepStats,
  computeWeightStats,
} from "../domain/health.js";
import { calcAge } from "../domain/nutrition.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";
import { ensureDefaultHabits } from "./dashboard.js";

const uuidSchema = z.string().uuid("Invalid ID");

const dateRangeQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const createWeightSchema = z.object({
  weightKg: z.number().min(20, "Weight must be at least 20 kg").max(300, "Weight must be at most 300 kg"),
  measuredAt: z.string().datetime({ offset: true }).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(400).nullable().optional(),
  clientRequestId: z.string().trim().min(1).max(100),
});

const optionalCm = z.number().min(10).max(300).nullable().optional();

const createMeasurementSchema = z.object({
  measuredAt: z.string().datetime({ offset: true }).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  waistCm: optionalCm,
  chestCm: optionalCm,
  armCm: optionalCm,
  thighCm: optionalCm,
  notes: z.string().trim().max(400).nullable().optional(),
  clientRequestId: z.string().trim().min(1).max(100),
});

const createSleepSchema = z.object({
  sleepStart: z.string().datetime({ offset: true }),
  wakeAt: z.string().datetime({ offset: true }),
  selfQuality: z.number().int().min(1).max(5).nullable().optional(),
  deviceScore: z.number().int().min(0).max(100).nullable().optional(),
  notes: z.string().trim().max(400).nullable().optional(),
  clientRequestId: z.string().trim().min(1).max(100),
});

const createOutdoorSchema = z.object({
  minutes: z.number().int().min(1, "Minutes must be at least 1").max(720, "Minutes must be at most 720"),
  timeOfDay: z.enum(["MORNING", "MIDDAY", "AFTERNOON", "EVENING", "UNKNOWN"]).default("UNKNOWN"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(400).nullable().optional(),
  clientRequestId: z.string().trim().min(1).max(100),
});

const upsertCheckinSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  energy: z.number().int().min(1).max(5),
  appetite: z.number().int().min(1).max(5),
  wellness: z.number().int().min(1).max(5),
  notes: z.string().trim().max(400).nullable().optional(),
});

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

async function getProfileContext(tx: Prisma.TransactionClient, userId: string) {
  const profile = await tx.userProfile.findUnique({
    where: { userId },
    select: {
      timezone: true,
      heightCm: true,
      dateOfBirth: true,
      goalDirection: true,
      specialisedNeedsFlag: true,
    },
  });
  const timezone = profile?.timezone || DEFAULT_TIMEZONE;
  const today = getLocalDateString(new Date(), timezone);
  return {
    timezone,
    today,
    heightCm: profile?.heightCm ?? null,
    dateOfBirth: profile?.dateOfBirth ?? null,
    goalDirection: (profile?.goalDirection as "GAIN" | "LOSE" | "MAINTAIN" | null) ?? null,
    specialisedNeedsFlag: profile?.specialisedNeedsFlag ?? false,
  };
}

export function createHealthRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  // ── Weight ──────────────────────────────────────────────────────────────────

  router.get("/weight", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const query = dateRangeQuerySchema.safeParse(req.query);
      if (!query.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid date range query", query.error.flatten());
      }

      const data = await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);
          const fromDate = query.data.from ?? addDaysToDateString(ctx.today, -90);
          const toDate = query.data.to ?? ctx.today;

          const [entries, allEntries, weightTargets] = await Promise.all([
            tx.weightEntry.findMany({
              where: {
                userId,
                deletedAt: null,
                logDate: {
                  gte: parseDateStringToUtcDate(fromDate),
                  lte: parseDateStringToUtcDate(toDate),
                },
              },
              orderBy: { measuredAt: "desc" },
            }),
            tx.weightEntry.findMany({
              where: { userId, deletedAt: null },
              orderBy: { measuredAt: "asc" },
            }),
            tx.nutritionTarget.findMany({
              where: { userId, key: "WEIGHT_KG" },
              orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
              take: 1,
            }),
          ]);

          const targetWeightKg = weightTargets[0]?.value ?? null;
          const ageYears = ctx.dateOfBirth ? calcAge(ctx.dateOfBirth, new Date()) : null;

          const stats = computeWeightStats(
            allEntries.map((e) => ({
              logDate: toIsoDate(e.logDate),
              measuredAt: e.measuredAt,
              weightKg: e.weightKg,
            })),
            {
              targetWeightKg,
              heightCm: ctx.heightCm,
              ageYears,
            }
          );

          const weightCheckpoints = computeGentleWeightCheckpoints({
            startWeightKg: stats.earliestWeightKg,
            currentAvgWeightKg: stats.currentWeekAvgKg ?? stats.latestWeightKg,
            targetWeightKg,
            goalDirection: ctx.goalDirection,
            specialisedNeedsFlag: ctx.specialisedNeedsFlag,
          });

          return {
            today: ctx.today,
            targetWeightKg,
            entries: entries.map((e) => ({
              id: e.id,
              measuredAt: e.measuredAt.toISOString(),
              logDate: toIsoDate(e.logDate),
              weightKg: e.weightKg,
              notes: e.notes,
              source: e.source,
            })),
            stats,
            weightCheckpoints,
          };
        },
        db
      );

      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.post("/weight", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createWeightSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid weight payload", body.error.flatten());
      }

      const result = await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);

          const existing = await tx.weightEntry.findUnique({
            where: {
              userId_clientRequestId: { userId, clientRequestId: body.data.clientRequestId },
            },
          });
          if (existing) {
            if (!existing.deletedAt) {
              return {
                entry: {
                  id: existing.id,
                  measuredAt: existing.measuredAt.toISOString(),
                  logDate: toIsoDate(existing.logDate),
                  weightKg: existing.weightKg,
                  notes: existing.notes,
                  source: existing.source,
                },
                idempotentReplay: true,
              };
            }
            throw new AppError(
              409,
              "IDEMPOTENT_DELETED",
              "This request ID belongs to a previously deleted weight entry"
            );
          }

          const measuredAt = body.data.measuredAt ? new Date(body.data.measuredAt) : new Date();
          const logDateStr = body.data.date ?? getLocalDateString(measuredAt, ctx.timezone);
          const editCheck = validateEditableDate(logDateStr, ctx.today);
          if (!editCheck.ok) {
            throw new AppError(400, editCheck.code, editCheck.message);
          }

          const logDateObj = parseDateStringToUtcDate(logDateStr);
          const created = await tx.weightEntry.create({
            data: {
              userId,
              measuredAt,
              logDate: logDateObj,
              weightKg: Number(body.data.weightKg.toFixed(2)),
              notes: body.data.notes ?? null,
              source: "MANUAL",
              clientRequestId: body.data.clientRequestId,
            },
          });

          // Reconcile weekly weight_recordings habit automatically
          await ensureDefaultHabits(tx, userId);
          await tx.habitLog.create({
            data: {
              userId,
              habitKey: "weight_recordings",
              logDate: logDateObj,
              quantity: 1,
              source: "SYSTEM",
              sourceRecordId: created.id,
              clientRequestId: `weight:${created.id}`,
            },
          });

          return {
            entry: {
              id: created.id,
              measuredAt: created.measuredAt.toISOString(),
              logDate: toIsoDate(created.logDate),
              weightKg: created.weightKg,
              notes: created.notes,
              source: created.source,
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

  router.delete("/weight/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid weight entry ID");

      await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);
          const existing = await tx.weightEntry.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Weight entry not found");

          const editCheck = validateEditableDate(toIsoDate(existing.logDate), ctx.today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          await tx.weightEntry.update({
            where: { id: id.data },
            data: { deletedAt: new Date() },
          });

          // Remove derived habit log linked to this weight entry
          await tx.habitLog.deleteMany({
            where: { userId, sourceRecordId: id.data },
          });
        },
        db
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ── Body Measurements ───────────────────────────────────────────────────────

  router.get("/measurements", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const entries = await withUserDb(
        userId,
        (tx) =>
          tx.bodyMeasurement.findMany({
            where: { userId, deletedAt: null },
            orderBy: { measuredAt: "desc" },
            take: 30,
          }),
        db
      );

      res.json({
        entries: entries.map((e) => ({
          id: e.id,
          measuredAt: e.measuredAt.toISOString(),
          logDate: toIsoDate(e.logDate),
          waistCm: e.waistCm,
          chestCm: e.chestCm,
          armCm: e.armCm,
          thighCm: e.thighCm,
          notes: e.notes,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/measurements", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createMeasurementSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid measurement payload", body.error.flatten());
      }
      const { waistCm, chestCm, armCm, thighCm } = body.data;
      if (waistCm == null && chestCm == null && armCm == null && thighCm == null) {
        throw new AppError(400, "VALIDATION_ERROR", "Provide at least one measurement");
      }

      const result = await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);
          const existing = await tx.bodyMeasurement.findUnique({
            where: {
              userId_clientRequestId: { userId, clientRequestId: body.data.clientRequestId },
            },
          });
          if (existing) {
            if (!existing.deletedAt) {
              return { entry: existing, idempotentReplay: true };
            }
            throw new AppError(
              409,
              "IDEMPOTENT_DELETED",
              "This request ID belongs to a previously deleted measurement"
            );
          }

          const measuredAt = body.data.measuredAt ? new Date(body.data.measuredAt) : new Date();
          const logDateStr = body.data.date ?? getLocalDateString(measuredAt, ctx.timezone);
          const editCheck = validateEditableDate(logDateStr, ctx.today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          const created = await tx.bodyMeasurement.create({
            data: {
              userId,
              measuredAt,
              logDate: parseDateStringToUtcDate(logDateStr),
              waistCm: waistCm ?? null,
              chestCm: chestCm ?? null,
              armCm: armCm ?? null,
              thighCm: thighCm ?? null,
              notes: body.data.notes ?? null,
              source: "MANUAL",
              clientRequestId: body.data.clientRequestId,
            },
          });
          return { entry: created, idempotentReplay: false };
        },
        db
      );

      res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.delete("/measurements/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid measurement ID");

      await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);
          const existing = await tx.bodyMeasurement.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Measurement not found");

          const editCheck = validateEditableDate(toIsoDate(existing.logDate), ctx.today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          await tx.bodyMeasurement.update({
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

  // ── Sleep ───────────────────────────────────────────────────────────────────

  router.get("/sleep", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const query = dateRangeQuerySchema.safeParse(req.query);
      if (!query.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid date range", query.error.flatten());
      }

      const data = await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);
          const fromDate = query.data.from ?? addDaysToDateString(ctx.today, -30);
          const toDate = query.data.to ?? ctx.today;

          const [entries, sleepTargets] = await Promise.all([
            tx.sleepEntry.findMany({
              where: {
                userId,
                deletedAt: null,
                logDate: {
                  gte: parseDateStringToUtcDate(fromDate),
                  lte: parseDateStringToUtcDate(toDate),
                },
              },
              orderBy: { wakeAt: "desc" },
            }),
            tx.nutritionTarget.findMany({
              where: { userId, key: "SLEEP_DURATION_MIN" },
              orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
              take: 1,
            }),
          ]);

          const stats = computeSleepStats(
            entries.map((e) => ({
              sleepStart: e.sleepStart,
              wakeAt: e.wakeAt,
              durationMinutes: e.durationMinutes,
            })),
            ctx.timezone
          );

          return {
            today: ctx.today,
            sleepTargetMinutes: sleepTargets[0]?.value ?? null,
            entries: entries.map((e) => ({
              id: e.id,
              sleepStart: e.sleepStart.toISOString(),
              wakeAt: e.wakeAt.toISOString(),
              logDate: toIsoDate(e.logDate),
              durationMinutes: e.durationMinutes,
              selfQuality: e.selfQuality,
              deviceScore: e.deviceScore,
              notes: e.notes,
              source: e.source,
            })),
            stats,
          };
        },
        db
      );

      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.post("/sleep", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createSleepSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid sleep payload", body.error.flatten());
      }

      const sleepStart = new Date(body.data.sleepStart);
      const wakeAt = new Date(body.data.wakeAt);
      const durationMinutes = Math.round((wakeAt.getTime() - sleepStart.getTime()) / 60000);

      if (durationMinutes <= 0) {
        throw new AppError(400, "INVALID_SLEEP_RANGE", "Wake time must be after sleep start time.");
      }
      if (durationMinutes >= 1440) {
        throw new AppError(400, "INVALID_SLEEP_RANGE", "Sleep duration must be under 24 hours.");
      }

      const result = await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);
          const existing = await tx.sleepEntry.findUnique({
            where: {
              userId_clientRequestId: { userId, clientRequestId: body.data.clientRequestId },
            },
          });
          if (existing) {
            if (!existing.deletedAt) {
              return {
                entry: {
                  id: existing.id,
                  sleepStart: existing.sleepStart.toISOString(),
                  wakeAt: existing.wakeAt.toISOString(),
                  logDate: toIsoDate(existing.logDate),
                  durationMinutes: existing.durationMinutes,
                  selfQuality: existing.selfQuality,
                  deviceScore: existing.deviceScore,
                  notes: existing.notes,
                  source: existing.source,
                },
                idempotentReplay: true,
              };
            }
            throw new AppError(
              409,
              "IDEMPOTENT_DELETED",
              "This request ID belongs to a previously deleted sleep entry"
            );
          }

          // Sleep crossing midnight belongs to the local date of waking
          const logDateStr = getLocalDateString(wakeAt, ctx.timezone);
          const editCheck = validateEditableDate(logDateStr, ctx.today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          const created = await tx.sleepEntry.create({
            data: {
              userId,
              sleepStart,
              wakeAt,
              logDate: parseDateStringToUtcDate(logDateStr),
              durationMinutes,
              selfQuality: body.data.selfQuality ?? null,
              deviceScore: body.data.deviceScore ?? null,
              notes: body.data.notes ?? null,
              source: "MANUAL",
              clientRequestId: body.data.clientRequestId,
            },
          });

          return {
            entry: {
              id: created.id,
              sleepStart: created.sleepStart.toISOString(),
              wakeAt: created.wakeAt.toISOString(),
              logDate: toIsoDate(created.logDate),
              durationMinutes: created.durationMinutes,
              selfQuality: created.selfQuality,
              deviceScore: created.deviceScore,
              notes: created.notes,
              source: created.source,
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

  router.delete("/sleep/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid sleep entry ID");

      await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);
          const existing = await tx.sleepEntry.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Sleep entry not found");

          const editCheck = validateEditableDate(toIsoDate(existing.logDate), ctx.today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          await tx.sleepEntry.update({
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

  // ── Outdoor / Sunlight ──────────────────────────────────────────────────────

  router.get("/outdoor", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const query = dateRangeQuerySchema.safeParse(req.query);
      if (!query.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid date range", query.error.flatten());
      }

      const data = await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);
          const { weekStart, weekEnd } = getMondayToSundayWeek(ctx.today);
          const fromDate = query.data.from ?? addDaysToDateString(ctx.today, -30);
          const toDate = query.data.to ?? ctx.today;

          const entries = await tx.outdoorEntry.findMany({
            where: {
              userId,
              deletedAt: null,
              logDate: {
                gte: parseDateStringToUtcDate(fromDate < weekStart ? fromDate : weekStart),
                lte: parseDateStringToUtcDate(toDate > weekEnd ? toDate : weekEnd),
              },
            },
            orderBy: [{ logDate: "desc" }, { createdAt: "desc" }],
          });

          const mapped = entries.map((e) => ({
            id: e.id,
            logDate: toIsoDate(e.logDate),
            minutes: e.minutes,
            timeOfDay: e.timeOfDay,
            notes: e.notes,
            source: e.source,
          }));

          const weeklyTotalMinutes = computeOutdoorWeeklyTotal(mapped, weekStart, weekEnd);
          const todayTotalMinutes = mapped
            .filter((e) => e.logDate === ctx.today)
            .reduce((sum, e) => sum + e.minutes, 0);

          return {
            today: ctx.today,
            weekStart,
            weekEnd,
            weeklyTotalMinutes,
            todayTotalMinutes,
            entries: mapped.filter((e) => e.logDate >= fromDate && e.logDate <= toDate),
          };
        },
        db
      );

      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.post("/outdoor", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createOutdoorSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid outdoor payload", body.error.flatten());
      }

      const result = await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);
          const existing = await tx.outdoorEntry.findUnique({
            where: {
              userId_clientRequestId: { userId, clientRequestId: body.data.clientRequestId },
            },
          });
          if (existing) {
            if (!existing.deletedAt) {
              return {
                entry: {
                  id: existing.id,
                  logDate: toIsoDate(existing.logDate),
                  minutes: existing.minutes,
                  timeOfDay: existing.timeOfDay,
                  notes: existing.notes,
                  source: existing.source,
                },
                idempotentReplay: true,
              };
            }
            throw new AppError(
              409,
              "IDEMPOTENT_DELETED",
              "This request ID belongs to a previously deleted outdoor entry"
            );
          }

          const logDateStr = body.data.date ?? ctx.today;
          const editCheck = validateEditableDate(logDateStr, ctx.today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          const created = await tx.outdoorEntry.create({
            data: {
              userId,
              logDate: parseDateStringToUtcDate(logDateStr),
              minutes: body.data.minutes,
              timeOfDay: body.data.timeOfDay,
              notes: body.data.notes ?? null,
              source: "MANUAL",
              clientRequestId: body.data.clientRequestId,
            },
          });

          return {
            entry: {
              id: created.id,
              logDate: toIsoDate(created.logDate),
              minutes: created.minutes,
              timeOfDay: created.timeOfDay,
              notes: created.notes,
              source: created.source,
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

  router.delete("/outdoor/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid outdoor entry ID");

      await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);
          const existing = await tx.outdoorEntry.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Outdoor entry not found");

          const editCheck = validateEditableDate(toIsoDate(existing.logDate), ctx.today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          await tx.outdoorEntry.update({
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

  // ── Daily Check-in ──────────────────────────────────────────────────────────

  router.get("/checkin", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const requestedDate =
        typeof req.query["date"] === "string" ? req.query["date"] : undefined;

      const data = await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);
          const validated = validateViewDate(requestedDate, ctx.today);
          if (!validated.ok) throw new AppError(400, validated.code, validated.message);

          const checkin = await tx.dailyCheckin.findUnique({
            where: {
              userId_logDate: {
                userId,
                logDate: parseDateStringToUtcDate(validated.date),
              },
            },
          });

          return {
            date: validated.date,
            today: ctx.today,
            isEditable: validateEditableDate(validated.date, ctx.today).ok,
            checkin: checkin
              ? {
                  id: checkin.id,
                  logDate: toIsoDate(checkin.logDate),
                  energy: checkin.energy,
                  appetite: checkin.appetite,
                  wellness: checkin.wellness,
                  notes: checkin.notes,
                }
              : null,
          };
        },
        db
      );

      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.put("/checkin", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = upsertCheckinSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid check-in payload", body.error.flatten());
      }

      const checkin = await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);
          const editCheck = validateEditableDate(body.data.date, ctx.today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          const logDate = parseDateStringToUtcDate(editCheck.date);
          const row = await tx.dailyCheckin.upsert({
            where: { userId_logDate: { userId, logDate } },
            update: {
              energy: body.data.energy,
              appetite: body.data.appetite,
              wellness: body.data.wellness,
              notes: body.data.notes ?? null,
            },
            create: {
              userId,
              logDate,
              energy: body.data.energy,
              appetite: body.data.appetite,
              wellness: body.data.wellness,
              notes: body.data.notes ?? null,
            },
          });

          return {
            id: row.id,
            logDate: toIsoDate(row.logDate),
            energy: row.energy,
            appetite: row.appetite,
            wellness: row.wellness,
            notes: row.notes,
          };
        },
        db
      );

      res.json({ checkin });
    } catch (err) {
      next(err);
    }
  });

  // ── Home Summary & Insights ─────────────────────────────────────────────────

  router.get("/health-data/summary", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const requestedDate =
        typeof req.query["date"] === "string" ? req.query["date"] : undefined;

      const summary = await withUserDb(
        userId,
        async (tx) => {
          const ctx = await getProfileContext(tx, userId);
          const viewCheck = validateViewDate(requestedDate, ctx.today);
          if (!viewCheck.ok) throw new AppError(400, viewCheck.code, viewCheck.message);
          const date = viewCheck.date;

          const [weights, daySleeps, outdoorToday, checkinToday] = await Promise.all([
            tx.weightEntry.findMany({
              where: { userId, deletedAt: null },
              orderBy: { measuredAt: "asc" },
            }),
            tx.sleepEntry.findMany({
              where: {
                userId,
                deletedAt: null,
                logDate: parseDateStringToUtcDate(date),
              },
              orderBy: { wakeAt: "desc" },
            }),
            tx.outdoorEntry.findMany({
              where: {
                userId,
                deletedAt: null,
                logDate: parseDateStringToUtcDate(date),
              },
            }),
            tx.dailyCheckin.findUnique({
              where: {
                userId_logDate: { userId, logDate: parseDateStringToUtcDate(date) },
              },
            }),
          ]);

          const weightStats = computeWeightStats(
            weights.map((w) => ({
              logDate: toIsoDate(w.logDate),
              measuredAt: w.measuredAt,
              weightKg: w.weightKg,
            }))
          );

          const totalSleepMinutes = daySleeps.reduce((sum, s) => sum + s.durationMinutes, 0);
          const outdoorMinutesToday = outdoorToday.reduce((sum, e) => sum + e.minutes, 0);

          return {
            date,
            latestWeightKg: weightStats.latestWeightKg,
            weeklyAvgWeightKg: weightStats.currentWeekAvgKg,
            lastSleepMinutes: daySleeps.length > 0 ? totalSleepMinutes : null,
            outdoorMinutesToday: outdoorToday.length > 0 ? outdoorMinutesToday : null,
            checkinToday: checkinToday
              ? {
                  energy: checkinToday.energy,
                  appetite: checkinToday.appetite,
                  wellness: checkinToday.wellness,
                }
              : null,
          };
        },
        db
      );

      res.json(summary);
    } catch (err) {
      next(err);
    }
  });

  router.get("/health-data/insights", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;

      const insights = await withUserDb(
        userId,
        async (tx) => {
          const [weights, sleeps, checkins] = await Promise.all([
            tx.weightEntry.findMany({
              where: { userId, deletedAt: null },
              orderBy: { measuredAt: "asc" },
            }),
            tx.sleepEntry.findMany({
              where: { userId, deletedAt: null },
              orderBy: { logDate: "asc" },
            }),
            tx.dailyCheckin.findMany({
              where: { userId },
              orderBy: { logDate: "asc" },
            }),
          ]);

          const weightStats = computeWeightStats(
            weights.map((w) => ({
              logDate: toIsoDate(w.logDate),
              measuredAt: w.measuredAt,
              weightKg: w.weightKg,
            }))
          );

          const checkinByDate = new Map(
            checkins.map((c) => [toIsoDate(c.logDate), c])
          );
          const sleepByDate = new Map<string, number>();
          for (const s of sleeps) {
            const d = toIsoDate(s.logDate);
            sleepByDate.set(d, (sleepByDate.get(d) ?? 0) + s.durationMinutes);
          }

          const sleepVsEnergy: Array<{
            date: string;
            sleepHours: number;
            energy: number;
          }> = [];
          for (const [date, mins] of sleepByDate.entries()) {
            const c = checkinByDate.get(date);
            if (c) {
              sleepVsEnergy.push({
                date,
                sleepHours: Number((mins / 60).toFixed(2)),
                energy: c.energy,
              });
            }
          }

          return {
            weeklyAverageWeight: weightStats.weeklyAverages,
            sleepVsEnergy,
          };
        },
        db
      );

      res.json(insights);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
