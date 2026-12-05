import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import {
  addDaysToDateString,
  DEFAULT_TIMEZONE,
  getLocalDateString,
  getMondayToSundayWeek,
  isValidIsoDateString,
  parseDateStringToUtcDate,
} from "../domain/habits.js";
import {
  LIFE_MODE_PRESETS,
  LIFE_MODE_TYPES,
  resolveActiveLifeMode,
  summarizeWeeklyHabitPatterns,
} from "../domain/lifeModes.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";
import { ensureDefaultHabits } from "./dashboard.js";

const uuidSchema = z.string().uuid("Invalid ID");
const isoDateSchema = z.string().refine(isValidIsoDateString, "Date must be YYYY-MM-DD");

const createLifeModeSchema = z
  .object({
    mode: z.enum(LIFE_MODE_TYPES),
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.nullable().optional(),
    pauseReminders: z.boolean().optional(),
    softenTargets: z.boolean().optional(),
    note: z.string().trim().max(240).nullable().optional(),
  })
  .refine(
    (d) => !d.endDate || !d.startDate || d.endDate >= d.startDate,
    "End date cannot be earlier than start date"
  );

const upsertReflectionSchema = z.object({
  weekStartDate: isoDateSchema,
  highlight: z.string().trim().max(400).nullable().optional(),
  blockerNote: z.string().trim().max(400).nullable().optional(),
  nextWeekFocus: z.string().trim().max(300).nullable().optional(),
});

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function createLifeModesRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  // GET /api/life-modes
  router.get("/life-modes", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const requestedDate = typeof req.query["date"] === "string" ? req.query["date"] : undefined;
      if (requestedDate && !isValidIsoDateString(requestedDate)) {
        throw new AppError(400, "INVALID_DATE", "date must be YYYY-MM-DD");
      }

      const data = await withUserDb(
        userId,
        async (tx) => {
          const profile = await tx.userProfile.findUnique({
            where: { userId },
            select: { timezone: true },
          });
          const tz = profile?.timezone || DEFAULT_TIMEZONE;
          const targetDate = requestedDate ?? getLocalDateString(new Date(), tz);

          const periods = await tx.lifeModePeriod.findMany({
            where: { userId, deletedAt: null },
            orderBy: { createdAt: "desc" },
            take: 15,
          });

          const mapped = periods.map((p) => ({
            id: p.id,
            mode: p.mode,
            startDate: toIsoDate(p.startDate),
            endDate: p.endDate ? toIsoDate(p.endDate) : null,
            pauseReminders: p.pauseReminders,
            softenTargets: p.softenTargets,
            note: p.note,
            deletedAt: p.deletedAt,
            createdAt: p.createdAt,
          }));

          const activeMode = resolveActiveLifeMode(mapped, targetDate);

          return {
            date: targetDate,
            activeMode,
            periods: mapped.map((p) => ({
              id: p.id,
              mode: p.mode,
              label: LIFE_MODE_PRESETS[p.mode].label,
              startDate: p.startDate,
              endDate: p.endDate,
              pauseReminders: p.pauseReminders,
              softenTargets: p.softenTargets,
              note: p.note,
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

  // POST /api/life-modes
  router.post("/life-modes", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const parsed = createLifeModeSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid life mode payload", parsed.error.flatten());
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
          const startDate = parsed.data.startDate ?? today;
          const endDate = parsed.data.endDate ?? null;

          if (endDate && endDate < startDate) {
            throw new AppError(400, "VALIDATION_ERROR", "End date cannot be before start date");
          }

          const preset = LIFE_MODE_PRESETS[parsed.data.mode];

          // Close any open-ended previous period before startDate so modes don't silently stack forever
          const openPeriods = await tx.lifeModePeriod.findMany({
            where: { userId, deletedAt: null, endDate: null },
          });
          const dayBefore = addDaysToDateString(startDate, -1);
          for (const open of openPeriods) {
            const openStart = toIsoDate(open.startDate);
            if (openStart < startDate) {
              await tx.lifeModePeriod.update({
                where: { id: open.id },
                data: { endDate: parseDateStringToUtcDate(dayBefore) },
              });
            } else {
              await tx.lifeModePeriod.update({
                where: { id: open.id },
                data: { deletedAt: new Date() },
              });
            }
          }

          const created = await tx.lifeModePeriod.create({
            data: {
              userId,
              mode: parsed.data.mode,
              startDate: parseDateStringToUtcDate(startDate),
              endDate: endDate ? parseDateStringToUtcDate(endDate) : null,
              pauseReminders: parsed.data.pauseReminders ?? preset.defaultPauseReminders,
              softenTargets: parsed.data.softenTargets ?? preset.defaultSoftenTargets,
              note: parsed.data.note ?? null,
            },
          });

          return {
            id: created.id,
            mode: created.mode,
            label: preset.label,
            shortLabel: preset.shortLabel,
            gentleNote: preset.gentleNote,
            startDate: toIsoDate(created.startDate),
            endDate: created.endDate ? toIsoDate(created.endDate) : null,
            pauseReminders: created.pauseReminders,
            softenTargets: created.softenTargets,
            note: created.note,
          };
        },
        db
      );

      res.status(201).json({ activeMode: result });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/life-modes/:id (ends/removes a mode)
  router.delete("/life-modes/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid life mode ID");
      }

      await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.lifeModePeriod.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) {
            throw new AppError(404, "NOT_FOUND", "Life mode period not found");
          }
          await tx.lifeModePeriod.update({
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

  // GET /api/reflections/weekly?date=YYYY-MM-DD
  router.get("/reflections/weekly", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const requestedDate = typeof req.query["date"] === "string" ? req.query["date"] : undefined;
      if (requestedDate && !isValidIsoDateString(requestedDate)) {
        throw new AppError(400, "INVALID_DATE", "date must be YYYY-MM-DD");
      }

      const data = await withUserDb(
        userId,
        async (tx) => {
          const profile = await tx.userProfile.findUnique({
            where: { userId },
            select: { timezone: true },
          });
          const tz = profile?.timezone || DEFAULT_TIMEZONE;
          const anchor = requestedDate ?? getLocalDateString(new Date(), tz);
          const { weekStart, weekEnd } = getMondayToSundayWeek(anchor);
          const startObj = parseDateStringToUtcDate(weekStart);
          const endObj = parseDateStringToUtcDate(weekEnd);

          const [habits, logs, skipContexts, reflection, modes] = await Promise.all([
            ensureDefaultHabits(tx, userId),
            tx.habitLog.findMany({
              where: { userId, logDate: { gte: startObj, lte: endObj } },
              select: { habitKey: true, logDate: true, quantity: true },
            }),
            tx.habitSkipContext.findMany({
              where: { userId, logDate: { gte: startObj, lte: endObj } },
              select: { habitKey: true, logDate: true, reasonTag: true, note: true },
            }),
            tx.weeklyReflection.findUnique({
              where: { userId_weekStartDate: { userId, weekStartDate: startObj } },
            }),
            tx.lifeModePeriod.findMany({
              where: { userId, deletedAt: null },
              orderBy: { createdAt: "desc" },
              take: 10,
            }),
          ]);

          const patterns = summarizeWeeklyHabitPatterns(
            habits.map((h) => ({
              key: h.key,
              label: h.label,
              kind: h.kind,
              isActive: h.isActive,
            })),
            logs.map((l) => ({
              habitKey: l.habitKey,
              logDate: toIsoDate(l.logDate),
              quantity: l.quantity,
            })),
            skipContexts.map((c) => ({
              habitKey: c.habitKey,
              logDate: toIsoDate(c.logDate),
              reasonTag: c.reasonTag,
            })),
            weekStart,
            weekEnd
          );

          const lifeModesThisWeek = modes
            .filter((m) => {
              const s = toIsoDate(m.startDate);
              const e = m.endDate ? toIsoDate(m.endDate) : "9999-12-31";
              return s <= weekEnd && e >= weekStart;
            })
            .map((m) => ({
              id: m.id,
              mode: m.mode,
              label: LIFE_MODE_PRESETS[m.mode].label,
              startDate: toIsoDate(m.startDate),
              endDate: m.endDate ? toIsoDate(m.endDate) : null,
            }));

          return {
            weekStart,
            weekEnd,
            patterns,
            lifeModesThisWeek,
            reflection: reflection
              ? {
                  id: reflection.id,
                  weekStartDate: toIsoDate(reflection.weekStartDate),
                  highlight: reflection.highlight,
                  blockerNote: reflection.blockerNote,
                  nextWeekFocus: reflection.nextWeekFocus,
                  updatedAt: reflection.updatedAt.toISOString(),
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

  // PUT /api/reflections/weekly
  router.put("/reflections/weekly", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const parsed = upsertReflectionSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid weekly reflection payload", parsed.error.flatten());
      }

      const { weekStart } = getMondayToSundayWeek(parsed.data.weekStartDate);
      const weekStartObj = parseDateStringToUtcDate(weekStart);

      const saved = await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.weeklyReflection.findUnique({
            where: { userId_weekStartDate: { userId, weekStartDate: weekStartObj } },
          });
          if (existing) {
            return tx.weeklyReflection.update({
              where: { id: existing.id },
              data: {
                highlight: parsed.data.highlight ?? null,
                blockerNote: parsed.data.blockerNote ?? null,
                nextWeekFocus: parsed.data.nextWeekFocus ?? null,
              },
            });
          }
          return tx.weeklyReflection.create({
            data: {
              userId,
              weekStartDate: weekStartObj,
              highlight: parsed.data.highlight ?? null,
              blockerNote: parsed.data.blockerNote ?? null,
              nextWeekFocus: parsed.data.nextWeekFocus ?? null,
            },
          });
        },
        db
      );

      res.json({
        reflection: {
          id: saved.id,
          weekStartDate: toIsoDate(saved.weekStartDate),
          highlight: saved.highlight,
          blockerNote: saved.blockerNote,
          nextWeekFocus: saved.nextWeekFocus,
          updatedAt: saved.updatedAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
