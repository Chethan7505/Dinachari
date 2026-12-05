import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import {
  DEFAULT_TIMEZONE,
  getLocalDateString,
  parseDateStringToUtcDate,
  validateEditableDate,
  validateViewDate,
} from "../domain/habits.js";
import type { AppEnv } from "../env.js";
import { timingSafeEqualStrings } from "../lib/crypto.js";
import { AppError } from "../lib/errors.js";
import { createWebPushProvider, type WebPushProvider } from "../lib/push.js";
import {
  createReminderScheduler,
  ensureDefaultNotificationSetup,
} from "../lib/scheduler.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

const uuidSchema = z.string().uuid("Invalid ID");
const hhmmSchema = z
  .string()
  .trim()
  .regex(/^\d{2}:\d{2}(:\d{2})?$/, "Time must be HH:MM")
  .transform((v) => v.slice(0, 5));

const updatePreferenceSchema = z.object({
  pushEnabled: z.boolean().optional(),
  dailyReviewEnabled: z.boolean().optional(),
  dailyReviewTime: hhmmSchema.optional(),
  timezone: z.string().trim().min(1).max(60).optional(),
  quietHoursStart: hhmmSchema.nullable().optional(),
  quietHoursEnd: hhmmSchema.nullable().optional(),
});

const subscribeSchema = z.object({
  endpoint: z.string().url("Valid push endpoint URL required"),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
  deviceLabel: z.string().trim().max(80).nullable().optional(),
  userAgent: z.string().trim().max(250).nullable().optional(),
});

const createReminderSchema = z.object({
  type: z
    .enum([
      "DAILY_LOG_REVIEW",
      "BREAKFAST_LOG",
      "LUNCH_LOG",
      "DINNER_LOG",
      "WATER_INTAKE",
      "SUPPLEMENT",
      "WORKOUT",
      "WEIGHT_RECORDING",
      "SLEEP_LOG",
      "CUSTOM",
    ])
    .default("CUSTOM"),
  title: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(240),
  targetRoute: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine(
      (v) => v.startsWith("/") && !v.startsWith("//") && !v.includes("://"),
      "Target route must be a relative in-app path starting with /"
    )
    .default("/app"),
  scheduledTime: hhmmSchema.default("20:45"),
  frequency: z.enum(["DAILY", "WEEKDAYS", "WEEKENDS", "CUSTOM"]).default("DAILY"),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  enabled: z.boolean().default(true),
});

const updateReminderSchema = createReminderSchema.partial();

const dailyReviewBodySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  completed: z.boolean(),
});

export function createNotificationsRouter(deps: {
  env: AppEnv;
  db: PrismaClient;
  pushProvider?: WebPushProvider;
}): Router {
  const { env, db } = deps;
  const pushProvider = deps.pushProvider ?? createWebPushProvider(env);
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  // ── VAPID Public Key ────────────────────────────────────────────────────────
  router.get("/notifications/public-key", requireAuth, (_req, res) => {
    res.json({
      configured: pushProvider.isConfigured(),
      publicKey: pushProvider.getPublicKey(),
    });
  });

  // ── Preferences ─────────────────────────────────────────────────────────────
  router.get("/notifications/preferences", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const { preference } = await ensureDefaultNotificationSetup(db, userId);
      res.json({ preference });
    } catch (err) {
      next(err);
    }
  });

  router.put("/notifications/preferences", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = updatePreferenceSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid preferences", body.error.flatten());
      }

      await ensureDefaultNotificationSetup(db, userId);

      const preference = await withUserDb(
        userId,
        async (tx) => {
          const updated = await tx.notificationPreference.update({
            where: { userId },
            data: body.data,
          });

          // Keep primary DAILY_LOG_REVIEW reminder in sync if time/enabled/timezone changed
          if (
            body.data.dailyReviewTime !== undefined ||
            body.data.dailyReviewEnabled !== undefined ||
            body.data.timezone !== undefined
          ) {
            await tx.reminderSchedule.updateMany({
              where: { userId, type: "DAILY_LOG_REVIEW", deletedAt: null },
              data: {
                scheduledTime: body.data.dailyReviewTime,
                enabled: body.data.dailyReviewEnabled,
                timezone: body.data.timezone,
              },
            });
          }

          return updated;
        },
        db
      );

      res.json({ preference });
    } catch (err) {
      next(err);
    }
  });

  // ── Push Subscriptions ──────────────────────────────────────────────────────
  router.get("/notifications/subscriptions", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const subs = await withUserDb(
        userId,
        (tx) =>
          tx.pushSubscription.findMany({
            where: { userId, isActive: true },
            select: {
              id: true,
              deviceLabel: true,
              userAgent: true,
              isActive: true,
              lastSuccessAt: true,
              createdAt: true,
            },
            orderBy: { createdAt: "desc" },
          }),
        db
      );
      res.json({ subscriptions: subs });
    } catch (err) {
      next(err);
    }
  });

  router.post("/notifications/subscriptions", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = subscribeSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid push subscription", body.error.flatten());
      }

      await ensureDefaultNotificationSetup(db, userId);

      const sub = await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.pushSubscription.findUnique({
            where: { endpoint: body.data.endpoint },
          });
          if (existing && existing.userId !== userId) {
            throw new AppError(409, "ENDPOINT_CONFLICT", "Subscription endpoint belongs to another account");
          }
          const saved = await tx.pushSubscription.upsert({
            where: { endpoint: body.data.endpoint },
            update: {
              p256dh: body.data.keys.p256dh,
              auth: body.data.keys.auth,
              deviceLabel: body.data.deviceLabel ?? null,
              userAgent: body.data.userAgent ?? null,
              isActive: true,
            },
            create: {
              userId,
              endpoint: body.data.endpoint,
              p256dh: body.data.keys.p256dh,
              auth: body.data.keys.auth,
              deviceLabel: body.data.deviceLabel ?? null,
              userAgent: body.data.userAgent ?? null,
              isActive: true,
            },
            select: {
              id: true,
              deviceLabel: true,
              isActive: true,
              createdAt: true,
            },
          });

          await tx.notificationPreference.update({
            where: { userId },
            data: { pushEnabled: true },
          });

          return saved;
        },
        db
      );

      res.status(201).json({ subscription: sub });
    } catch (err) {
      // Under PostgreSQL RLS, if another account owns this globally unique endpoint,
      // findUnique returns null and upsert hits Prisma P2002. Convert cleanly to 409.
      if (
        err &&
        typeof err === "object" &&
        "code" in err &&
        (err as { code?: string }).code === "P2002"
      ) {
        return next(
          new AppError(
            409,
            "ENDPOINT_CONFLICT",
            "This browser push subscription is currently linked to another account on this device."
          )
        );
      }
      next(err);
    }
  });

  router.delete("/notifications/subscriptions/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid subscription ID");

      await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.pushSubscription.findFirst({
            where: { id: id.data, userId },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Subscription not found");
          await tx.pushSubscription.delete({ where: { id: id.data } });
        },
        db
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ── Reminders ───────────────────────────────────────────────────────────────
  router.get("/reminders", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const { reminders } = await ensureDefaultNotificationSetup(db, userId);
      res.json({ reminders });
    } catch (err) {
      next(err);
    }
  });

  router.post("/reminders", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createReminderSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid reminder payload", body.error.flatten());
      }

      const { preference } = await ensureDefaultNotificationSetup(db, userId);
      const reminder = await withUserDb(
        userId,
        (tx) =>
          tx.reminderSchedule.create({
            data: {
              userId,
              type: body.data.type,
              title: body.data.title,
              message: body.data.message,
              targetRoute: body.data.targetRoute,
              scheduledTime: body.data.scheduledTime,
              frequency: body.data.frequency,
              weekdays: body.data.weekdays,
              timezone: preference.timezone || DEFAULT_TIMEZONE,
              enabled: body.data.enabled,
              isCustom: body.data.type === "CUSTOM",
            },
          }),
        db
      );
      res.status(201).json({ reminder });
    } catch (err) {
      next(err);
    }
  });

  async function handleUpdateReminder(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid reminder ID");

      const body = updateReminderSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid reminder update", body.error.flatten());
      }

      const reminder = await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.reminderSchedule.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Reminder not found");

          return tx.reminderSchedule.update({
            where: { id: id.data },
            data: body.data,
          });
        },
        db
      );
      res.json({ reminder });
    } catch (err) {
      next(err);
    }
  }

  router.patch("/reminders/:id", requireAuth, requireCsrf, handleUpdateReminder);
  router.put("/reminders/:id", requireAuth, requireCsrf, handleUpdateReminder);

  router.delete("/reminders/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid reminder ID");

      await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.reminderSchedule.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Reminder not found");
          await tx.reminderSchedule.update({
            where: { id: id.data },
            data: { enabled: false, deletedAt: new Date() },
          });
        },
        db
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ── Daily Review ────────────────────────────────────────────────────────────
  router.get("/daily-review", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const requestedDate = typeof req.query["date"] === "string" ? req.query["date"] : undefined;

      const data = await withUserDb(
        userId,
        async (tx) => {
          const profile = await tx.userProfile.findUnique({
            where: { userId },
            select: { timezone: true },
          });
          const tz = profile?.timezone || DEFAULT_TIMEZONE;
          const today = getLocalDateString(new Date(), tz);
          const validated = validateViewDate(requestedDate, today);
          if (!validated.ok) throw new AppError(400, validated.code, validated.message);

          const review = await tx.dailyReview.findUnique({
            where: {
              userId_logDate: { userId, logDate: parseDateStringToUtcDate(validated.date) },
            },
          });

          return {
            date: validated.date,
            today,
            completed: Boolean(review),
            completedAt: review?.completedAt.toISOString() ?? null,
          };
        },
        db
      );

      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.put("/daily-review", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = dailyReviewBodySchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid daily review payload", body.error.flatten());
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
          const editCheck = validateEditableDate(body.data.date, today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          const logDate = parseDateStringToUtcDate(editCheck.date);
          if (body.data.completed) {
            const row = await tx.dailyReview.upsert({
              where: { userId_logDate: { userId, logDate } },
              update: { completedAt: new Date() },
              create: { userId, logDate, completedAt: new Date() },
            });
            return {
              date: editCheck.date,
              completed: true,
              completedAt: row.completedAt.toISOString(),
            };
          }

          await tx.dailyReview.deleteMany({ where: { userId, logDate } });
          return { date: editCheck.date, completed: false, completedAt: null };
        },
        db
      );

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // ── Notification History ────────────────────────────────────────────────────
  router.get("/notifications/history", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const deliveries = await withUserDb(
        userId,
        (tx) =>
          tx.notificationDelivery.findMany({
            where: { userId },
            include: { reminder: { select: { title: true, type: true } } },
            orderBy: { dispatchedAt: "desc" },
            take: 30,
          }),
        db
      );
      res.json({
        history: deliveries.map((d) => ({
          id: d.id,
          logDate: d.logDate.toISOString().slice(0, 10),
          reminderTitle: d.reminder.title,
          status: d.status,
          dispatchedAt: d.dispatchedAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // ── Development / Explicit Test Notification ────────────────────────────────
  router.post("/notifications/test", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      if (!pushProvider.isConfigured()) {
        throw new AppError(
          503,
          "VAPID_NOT_CONFIGURED",
          "Push notifications are not configured on this server (missing VAPID keys)."
        );
      }

      const result = await withUserDb(
        userId,
        async (tx) => {
          const subs = await tx.pushSubscription.findMany({
            where: { userId, isActive: true },
          });
          if (subs.length === 0) {
            throw new AppError(400, "NO_SUBSCRIPTION", "No active push subscriptions for this account.");
          }
          const profile = await tx.userProfile.findUnique({
            where: { userId },
            select: { timezone: true },
          });
          const today = getLocalDateString(new Date(), profile?.timezone || DEFAULT_TIMEZONE);

          let sent = 0;
          let failed = 0;
          for (const sub of subs) {
            const outcome = await pushProvider.send(
              { id: sub.id, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
              {
                notificationId: crypto.randomUUID(),
                reminderId: "test",
                type: "DAILY_LOG_REVIEW",
                title: "Time for your daily check-in!",
                body: "Test notification from Dinachari.",
                logDate: today,
                targetRoute: "/app",
              }
            );
            if (outcome.ok) {
              sent += 1;
            } else {
              failed += 1;
              if (outcome.permanent) {
                await tx.pushSubscription.update({
                  where: { id: sub.id },
                  data: { isActive: false },
                });
              }
            }
          }
          return { sent, failed };
        },
        db
      );

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // ── Internal Cron Scheduler Endpoint (Vercel Cron uses GET + Bearer CRON_SECRET) ──
  async function handleCronDispatch(req: Request, res: Response, next: NextFunction) {
    try {
      const expected = env.CRON_SECRET?.trim();
      const authHeader = req.headers["authorization"] ?? "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";

      if (!expected || !token || !timingSafeEqualStrings(token, expected)) {
        throw new AppError(401, "UNAUTHORIZED", "Invalid or missing CRON_SECRET");
      }

      const scheduler = createReminderScheduler({
        db,
        pushProvider,
        triggerName: "VercelCronTrigger",
      });
      const summary = await scheduler.dispatchAll(new Date());
      res.json({ ok: true, summary });
    } catch (err) {
      next(err);
    }
  }

  router.post("/internal/cron/dispatch-reminders", handleCronDispatch);
  router.get("/internal/cron/dispatch-reminders", handleCronDispatch);

  // ── Per-Weekday Routine Schedules (P11) ─────────────────────────────────────
  const hhmmOptSchema = z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour)")
    .nullable()
    .optional();

  const weekdaySchedulesPutSchema = z.object({
    schedules: z
      .array(
        z.object({
          dayOfWeek: z.number().int().min(0).max(6),
          wakeTime: hhmmOptSchema,
          sleepTime: hhmmOptSchema,
          quietStart: hhmmOptSchema,
          quietEnd: hhmmOptSchema,
          isWorkoutDay: z.boolean().optional(),
        })
      )
      .min(1)
      .max(7),
  });

  router.get("/notifications/weekday-schedules", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const rows = await withUserDb(
        userId,
        async (tx) =>
          typeof tx.weekdaySchedule?.findMany === "function"
            ? tx.weekdaySchedule.findMany({
                where: { userId },
                orderBy: { dayOfWeek: "asc" },
              })
            : [],
        db
      );

      const byDay = new Map(rows.map((r) => [r.dayOfWeek, r]));
      const schedules = Array.from({ length: 7 }, (_, dayOfWeek) => {
        const hit = byDay.get(dayOfWeek);
        return {
          dayOfWeek,
          wakeTime: hit?.wakeTime ?? (dayOfWeek >= 5 ? "08:00" : "06:45"),
          sleepTime: hit?.sleepTime ?? (dayOfWeek >= 5 ? "23:30" : "22:45"),
          quietStart: hit?.quietStart ?? null,
          quietEnd: hit?.quietEnd ?? null,
          isWorkoutDay: hit?.isWorkoutDay ?? dayOfWeek < 5,
        };
      });

      res.json({ schedules });
    } catch (err) {
      next(err);
    }
  });

  router.put("/notifications/weekday-schedules", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const parsed = weekdaySchedulesPutSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid weekday schedule data", parsed.error.flatten());
      }
      const userId = req.auth!.user.id;
      const updated = await withUserDb(
        userId,
        async (tx) => {
          for (const item of parsed.data.schedules) {
            await tx.weekdaySchedule.upsert({
              where: { userId_dayOfWeek: { userId, dayOfWeek: item.dayOfWeek } },
              create: {
                userId,
                dayOfWeek: item.dayOfWeek,
                wakeTime: item.wakeTime ?? null,
                sleepTime: item.sleepTime ?? null,
                quietStart: item.quietStart ?? null,
                quietEnd: item.quietEnd ?? null,
                isWorkoutDay: item.isWorkoutDay ?? false,
              },
              update: {
                ...(item.wakeTime !== undefined ? { wakeTime: item.wakeTime } : {}),
                ...(item.sleepTime !== undefined ? { sleepTime: item.sleepTime } : {}),
                ...(item.quietStart !== undefined ? { quietStart: item.quietStart } : {}),
                ...(item.quietEnd !== undefined ? { quietEnd: item.quietEnd } : {}),
                ...(item.isWorkoutDay !== undefined ? { isWorkoutDay: item.isWorkoutDay } : {}),
              },
            });
          }
          return tx.weekdaySchedule.findMany({
            where: { userId },
            orderBy: { dayOfWeek: "asc" },
          });
        },
        db
      );

      const byDay = new Map(updated.map((r) => [r.dayOfWeek, r]));
      const schedules = Array.from({ length: 7 }, (_, dayOfWeek) => {
        const hit = byDay.get(dayOfWeek);
        return {
          dayOfWeek,
          wakeTime: hit?.wakeTime ?? (dayOfWeek >= 5 ? "08:00" : "06:45"),
          sleepTime: hit?.sleepTime ?? (dayOfWeek >= 5 ? "23:30" : "22:45"),
          quietStart: hit?.quietStart ?? null,
          quietEnd: hit?.quietEnd ?? null,
          isWorkoutDay: hit?.isWorkoutDay ?? dayOfWeek < 5,
        };
      });

      res.json({ schedules });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
