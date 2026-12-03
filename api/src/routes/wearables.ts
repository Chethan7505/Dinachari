import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import {
  DEFAULT_TIMEZONE,
  getLocalDateString,
  isValidIsoDateString,
  parseDateStringToUtcDate,
  validateEditableDate,
} from "../domain/habits.js";
import {
  classifyWearableImport,
  normalizeWearableJson,
  parseWearableCsv,
  WEARABLE_PROVIDERS,
  type ExistingWearableState,
  type NormalizedWearableBatch,
} from "../domain/wearables.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

const importRequestSchema = z.object({
  format: z.enum(["json", "csv"]).default("json"),
  provider: z.enum(WEARABLE_PROVIDERS).optional(),
  deviceName: z.string().trim().max(100).nullable().optional(),
  payload: z.unknown().optional(),
  csvText: z.string().max(1_500_000).optional(),
});

const manualActivitySchema = z
  .object({
    date: z.string().optional(),
    steps: z.coerce.number().int().min(0).max(200000).nullable().optional(),
    distanceMeters: z.coerce.number().min(0).max(500000).nullable().optional(),
    activeCaloriesKcal: z.coerce.number().min(0).max(20000).nullable().optional(),
    restingHeartRateBpm: z.coerce.number().int().min(25).max(240).nullable().optional(),
    avgHeartRateBpm: z.coerce.number().int().min(25).max(240).nullable().optional(),
    spo2Pct: z.coerce.number().min(50).max(100).nullable().optional(),
    notes: z.string().trim().max(300).nullable().optional(),
    clientRequestId: z.string().trim().min(1).max(100),
  })
  .refine(
    (a) =>
      a.steps != null ||
      a.distanceMeters != null ||
      a.activeCaloriesKcal != null ||
      a.restingHeartRateBpm != null ||
      a.avgHeartRateBpm != null ||
      a.spo2Pct != null,
    "Provide at least one activity metric"
  );

function parseIncomingBatch(
  body: z.infer<typeof importRequestSchema>,
  timezone: string
): NormalizedWearableBatch {
  if (body.format === "csv") {
    if (!body.csvText || !body.csvText.trim()) {
      throw new AppError(400, "VALIDATION_ERROR", "csvText is required when format is csv");
    }
    try {
      return parseWearableCsv(body.csvText, {
        provider: body.provider ?? "GENERIC_CSV",
        deviceName: body.deviceName ?? null,
        timezone,
      });
    } catch (err) {
      throw new AppError(
        400,
        "INVALID_CSV",
        err instanceof Error ? err.message : "Could not parse wearable CSV"
      );
    }
  }

  const rawJson =
    typeof body.payload === "string"
      ? (() => {
          try {
            return JSON.parse(body.payload);
          } catch {
            throw new AppError(400, "INVALID_JSON", "Invalid JSON payload");
          }
        })()
      : body.payload;

  if (!rawJson || typeof rawJson !== "object") {
    throw new AppError(400, "VALIDATION_ERROR", "payload object is required for JSON import");
  }

  const withOverrides = {
    ...(rawJson as Record<string, unknown>),
    ...(body.provider ? { provider: body.provider } : {}),
    ...(body.deviceName !== undefined ? { deviceName: body.deviceName } : {}),
  };

  try {
    return normalizeWearableJson(withOverrides, timezone);
  } catch (err) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      err instanceof Error ? err.message : "Invalid wearable JSON payload"
    );
  }
}

function assertNoFutureBatchDates(batch: NormalizedWearableBatch, today: string) {
  const futureDates: string[] = [];
  for (const a of batch.activitySummaries) {
    if (a.logDate > today) futureDates.push(a.logDate);
  }
  for (const s of batch.sleepSessions) {
    if (s.logDate > today) futureDates.push(s.logDate);
  }
  for (const w of batch.weightEntries) {
    if (w.logDate > today) futureDates.push(w.logDate);
  }
  for (const wo of batch.workoutSessions) {
    if (wo.logDate > today) futureDates.push(wo.logDate);
  }
  if (futureDates.length > 0) {
    throw new AppError(
      400,
      "FUTURE_DATE_NOT_ALLOWED",
      `Wearable import contains future date(s) after ${today} (e.g. ${futureDates[0]})`
    );
  }
}

export function createWearablesRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  async function loadExistingState(
    tx: Parameters<Parameters<typeof withUserDb>[1]>[0],
    userId: string
  ): Promise<ExistingWearableState> {
    const [activities, sleeps, weights, workouts] = await Promise.all([
      tx.dailyActivitySummary.findMany({
        where: { userId, deletedAt: null },
        select: { logDate: true, source: true, externalId: true },
      }),
      tx.sleepEntry.findMany({
        where: { userId, deletedAt: null },
        select: { sleepStart: true, wakeAt: true, source: true, externalId: true },
      }),
      tx.weightEntry.findMany({
        where: { userId, deletedAt: null },
        select: { logDate: true, source: true, externalId: true },
      }),
      tx.workoutSession.findMany({
        where: { userId, deletedAt: null },
        select: { logDate: true, category: true, source: true, externalId: true },
      }),
    ]);

    return {
      existingActivityExternalIds: new Set(
        activities.map((a) => a.externalId).filter((id): id is string => Boolean(id))
      ),
      existingSleepExternalIds: new Set(
        sleeps.map((s) => s.externalId).filter((id): id is string => Boolean(id))
      ),
      existingWeightExternalIds: new Set(
        weights.map((w) => w.externalId).filter((id): id is string => Boolean(id))
      ),
      existingWorkoutExternalIds: new Set(
        workouts.map((w) => w.externalId).filter((id): id is string => Boolean(id))
      ),
      manualActivityDates: new Set(
        activities
          .filter((a) => a.source === "MANUAL")
          .map((a) => a.logDate.toISOString().slice(0, 10))
      ),
      manualWeightDates: new Set(
        weights
          .filter((w) => w.source === "MANUAL")
          .map((w) => w.logDate.toISOString().slice(0, 10))
      ),
      manualSleepWindows: sleeps
        .filter((s) => s.source === "MANUAL")
        .map((s) => ({ sleepStart: s.sleepStart, wakeAt: s.wakeAt })),
      manualWorkoutKeys: new Set(
        workouts
          .filter((w) => w.source === "MANUAL")
          .map((w) => `${w.logDate.toISOString().slice(0, 10)}:${w.category}`)
      ),
    };
  }

  // POST /api/wearables/import/preview (dry-run; no DB writes)
  router.post("/wearables/import/preview", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = importRequestSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid import request", body.error.flatten());
      }

      const preview = await withUserDb(
        userId,
        async (tx) => {
          const profile = await tx.userProfile.findUnique({
            where: { userId },
            select: { timezone: true },
          });
          const tz = profile?.timezone || DEFAULT_TIMEZONE;
          const today = getLocalDateString(new Date(), tz);
          const batch = parseIncomingBatch(body.data, tz);
          assertNoFutureBatchDates(batch, today);
          const existing = await loadExistingState(tx, userId);
          const classified = classifyWearableImport(batch, existing);

          return {
            provider: batch.provider,
            deviceName: batch.deviceName,
            counts: classified.counts,
            breakdown: {
              activity: classified.toCreate.activitySummaries.length,
              sleep: classified.toCreate.sleepSessions.length,
              weight: classified.toCreate.weightEntries.length,
              workouts: classified.toCreate.workoutSessions.length,
            },
            conflictDetails: classified.conflictDetails.slice(0, 20),
          };
        },
        db
      );

      res.json(preview);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/wearables/import/confirm (writes records + batch log + habit reconciliation)
  router.post("/wearables/import/confirm", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = importRequestSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid import request", body.error.flatten());
      }

      const result = await withUserDb(
        userId,
        async (tx) => {
          const profile = await tx.userProfile.findUnique({
            where: { userId },
            select: { timezone: true },
          });
          const tz = profile?.timezone || DEFAULT_TIMEZONE;
          const today = getLocalDateString(new Date(), tz);
          const batch = parseIncomingBatch(body.data, tz);
          assertNoFutureBatchDates(batch, today);
          const existing = await loadExistingState(tx, userId);
          const classified = classifyWearableImport(batch, existing);

          for (const a of classified.toCreate.activitySummaries) {
            await tx.dailyActivitySummary.create({
              data: {
                userId,
                logDate: parseDateStringToUtcDate(a.logDate),
                steps: a.steps,
                distanceMeters: a.distanceMeters,
                activeCaloriesKcal: a.activeCaloriesKcal,
                restingHeartRateBpm: a.restingHeartRateBpm,
                avgHeartRateBpm: a.avgHeartRateBpm,
                spo2Pct: a.spo2Pct,
                source: "WEARABLE",
                externalId: a.externalId,
                deviceName: a.deviceName,
                notes: a.notes,
              },
            });
          }

          for (const s of classified.toCreate.sleepSessions) {
            await tx.sleepEntry.create({
              data: {
                userId,
                sleepStart: s.sleepStart,
                wakeAt: s.wakeAt,
                logDate: parseDateStringToUtcDate(s.logDate),
                durationMinutes: s.durationMinutes,
                deviceScore: s.deviceScore,
                stagesJson: (s.stagesJson as object) ?? undefined,
                source: "WEARABLE",
                externalId: s.externalId,
                notes: s.notes,
                clientRequestId: `wearable:sleep:${s.externalId}`,
              },
            });
          }

          const weightHabitDates = new Set<string>();
          for (const w of classified.toCreate.weightEntries) {
            await tx.weightEntry.create({
              data: {
                userId,
                measuredAt: w.measuredAt,
                logDate: parseDateStringToUtcDate(w.logDate),
                weightKg: w.weightKg,
                notes: w.notes,
                source: "WEARABLE",
                externalId: w.externalId,
                clientRequestId: `wearable:weight:${w.externalId}`,
              },
            });
            weightHabitDates.add(w.logDate);
          }

          const strengthHabitDates = new Set<string>();
          for (const wo of classified.toCreate.workoutSessions) {
            await tx.workoutSession.create({
              data: {
                userId,
                title: wo.title,
                category: wo.category,
                logDate: parseDateStringToUtcDate(wo.logDate),
                startedAt: wo.startedAt,
                endedAt: wo.endedAt,
                durationMinutes: wo.durationMinutes,
                status: "COMPLETED",
                notes: wo.notes,
                source: "WEARABLE",
                externalId: wo.externalId,
                clientRequestId: `wearable:workout:${wo.externalId}`,
              },
            });
            if (wo.category === "STRENGTH") {
              strengthHabitDates.add(wo.logDate);
            }
          }

          // Reconcile derived habits without double-counting
          for (const d of weightHabitDates) {
            const logDate = parseDateStringToUtcDate(d);
            const already = await tx.habitLog.findFirst({
              where: { userId, habitKey: "weight_recordings", logDate },
            });
            if (!already) {
              await tx.habitLog.create({
                data: {
                  userId,
                  habitKey: "weight_recordings",
                  logDate,
                  quantity: 1,
                  source: "WEARABLE",
                  clientRequestId: `wearable:habit:weight_recordings:${d}`,
                },
              });
            }
          }

          for (const d of strengthHabitDates) {
            const logDate = parseDateStringToUtcDate(d);
            const already = await tx.habitLog.findFirst({
              where: { userId, habitKey: "strength_training", logDate },
            });
            if (!already) {
              await tx.habitLog.create({
                data: {
                  userId,
                  habitKey: "strength_training",
                  logDate,
                  quantity: 1,
                  source: "WEARABLE",
                  clientRequestId: `wearable:habit:strength_training:${d}`,
                },
              });
            }
          }

          const savedBatch = await tx.wearableImportBatch.create({
            data: {
              userId,
              provider: batch.provider,
              recordsReceived: classified.counts.received,
              recordsCreated: classified.counts.toCreate,
              recordsSkippedDuplicate: classified.counts.duplicates,
              recordsSkippedManualConflict: classified.counts.manualConflicts,
              summaryJson: {
                deviceName: batch.deviceName,
                breakdown: {
                  activity: classified.toCreate.activitySummaries.length,
                  sleep: classified.toCreate.sleepSessions.length,
                  weight: classified.toCreate.weightEntries.length,
                  workouts: classified.toCreate.workoutSessions.length,
                },
              },
            },
          });

          return {
            batch: savedBatch,
            counts: classified.counts,
            conflictDetails: classified.conflictDetails.slice(0, 20),
          };
        },
        db
      );

      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/wearables/history
  router.get("/wearables/history", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const batches = await withUserDb(
        userId,
        (tx) =>
          tx.wearableImportBatch.findMany({
            where: { userId },
            orderBy: { importedAt: "desc" },
            take: 20,
          }),
        db
      );
      res.json({ batches });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/activity?from=YYYY-MM-DD&to=YYYY-MM-DD
  router.get("/activity", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const rawFrom = typeof req.query["from"] === "string" ? req.query["from"] : undefined;
      const rawTo = typeof req.query["to"] === "string" ? req.query["to"] : undefined;

      if (rawFrom !== undefined && !isValidIsoDateString(rawFrom)) {
        throw new AppError(400, "INVALID_DATE", "from must be YYYY-MM-DD");
      }
      if (rawTo !== undefined && !isValidIsoDateString(rawTo)) {
        throw new AppError(400, "INVALID_DATE", "to must be YYYY-MM-DD");
      }

      const entries = await withUserDb(
        userId,
        (tx) =>
          tx.dailyActivitySummary.findMany({
            where: {
              userId,
              deletedAt: null,
              ...(rawFrom || rawTo
                ? {
                    logDate: {
                      ...(rawFrom ? { gte: parseDateStringToUtcDate(rawFrom) } : {}),
                      ...(rawTo ? { lte: parseDateStringToUtcDate(rawTo) } : {}),
                    },
                  }
                : {}),
            },
            orderBy: { logDate: "desc" },
            take: 60,
          }),
        db
      );

      res.json({
        entries: entries.map((e) => ({
          ...e,
          logDate: e.logDate.toISOString().slice(0, 10),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/activity (manual daily activity fallback)
  router.post("/activity", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = manualActivitySchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid activity payload", body.error.flatten());
      }

      const entry = await withUserDb(
        userId,
        async (tx) => {
          const profile = await tx.userProfile.findUnique({
            where: { userId },
            select: { timezone: true },
          });
          const tz = profile?.timezone || DEFAULT_TIMEZONE;
          const today = getLocalDateString(new Date(), tz);
          const dateCheck = validateEditableDate(body.data.date, today);
          if (!dateCheck.ok) {
            throw new AppError(400, dateCheck.code, dateCheck.message);
          }

          const extId = `manual:${body.data.clientRequestId}`;
          const existing = await tx.dailyActivitySummary.findFirst({
            where: { userId, externalId: extId },
          });
          if (existing) {
            if (!existing.deletedAt) {
              return { entry: existing, idempotentReplay: true };
            }
            throw new AppError(
              409,
              "IDEMPOTENT_DELETED",
              "This request ID belongs to a previously deleted activity entry"
            );
          }

          const created = await tx.dailyActivitySummary.create({
            data: {
              userId,
              logDate: parseDateStringToUtcDate(dateCheck.date),
              steps: body.data.steps ?? null,
              distanceMeters: body.data.distanceMeters ?? null,
              activeCaloriesKcal: body.data.activeCaloriesKcal ?? null,
              restingHeartRateBpm: body.data.restingHeartRateBpm ?? null,
              avgHeartRateBpm: body.data.avgHeartRateBpm ?? null,
              spo2Pct: body.data.spo2Pct ?? null,
              source: "MANUAL",
              deviceName: "Manual entry",
              notes: body.data.notes ?? null,
              externalId: extId,
            },
          });
          return { entry: created, idempotentReplay: false };
        },
        db
      );

      res.status(entry.idempotentReplay ? 200 : 201).json({
        entry: {
          ...entry.entry,
          logDate: entry.entry.logDate.toISOString().slice(0, 10),
        },
        idempotentReplay: entry.idempotentReplay,
      });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/activity/:id (soft-delete)
  router.delete("/activity/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = z.string().uuid("Invalid activity ID").safeParse(req.params["id"]);
      if (!id.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid activity ID");
      }

      await withUserDb(
        userId,
        async (tx) => {
          const profile = await tx.userProfile.findUnique({
            where: { userId },
            select: { timezone: true },
          });
          const tz = profile?.timezone || DEFAULT_TIMEZONE;
          const today = getLocalDateString(new Date(), tz);

          const existing = await tx.dailyActivitySummary.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) {
            throw new AppError(404, "NOT_FOUND", "Activity entry not found");
          }

          const editCheck = validateEditableDate(existing.logDate.toISOString().slice(0, 10), today);
          if (!editCheck.ok) {
            throw new AppError(400, editCheck.code, editCheck.message);
          }

          await tx.dailyActivitySummary.update({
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

  return router;
}
