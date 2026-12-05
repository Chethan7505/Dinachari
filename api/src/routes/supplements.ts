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
  computeSupplementConsistency,
  computeSupplementRefillStatus,
  resolveScheduleStatusesForDate,
  summarizeSupplementIngredients,
  type IntakeInput,
  type ScheduleInput,
} from "../domain/supplements.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

const uuidSchema = z.string().uuid("Invalid ID");
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

const ingredientSchema = z.object({
  name: z.string().trim().min(1).max(80),
  amount: z.number().positive().max(100000),
  unit: z.string().trim().min(1).max(20),
  dailyValuePct: z.number().min(0).max(10000).nullable().optional(),
});

const scheduleBodySchema = z.object({
  supplementId: z.string().uuid(),
  doseQuantity: z.number().positive().max(100),
  doseUnit: z.string().trim().min(1).max(40),
  frequency: z.enum(["DAILY", "WEEKDAYS", "MULTIPLE_DAILY", "CUSTOM", "AS_NEEDED"]),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  scheduledTime: z.string().regex(/^\d{2}:\d{2}$/, "Time must be HH:MM").default("08:00"),
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.nullable().optional(),
  reminderEnabled: z.boolean().default(true),
  isPaused: z.boolean().default(false),
  notes: z.string().trim().max(300).nullable().optional(),
});

const createSupplementSchema = z.object({
  name: z.string().trim().min(1, "Supplement name is required").max(120),
  brand: z.string().trim().max(80).nullable().optional(),
  form: z.enum(["TABLET", "CAPSULE", "POWDER", "LIQUID", "CHEWABLE", "DROPS", "OTHER"]).default("TABLET"),
  servingSize: z.string().trim().min(1).max(60).default("1 tablet"),
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.nullable().optional(),
  isActive: z.boolean().default(true),
  servingsRemaining: z.number().min(0).max(10000).nullable().optional(),
  lowStockThreshold: z.number().min(0).max(5000).nullable().optional(),
  linkedGroceryName: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(400).nullable().optional(),
  ingredients: z.array(ingredientSchema).max(30).default([]),
  schedule: scheduleBodySchema.omit({ supplementId: true }).optional(),
});

const updateSupplementSchema = createSupplementSchema.partial();
const updateScheduleSchema = scheduleBodySchema.omit({ supplementId: true }).partial();

const createIntakeSchema = z.object({
  supplementId: z.string().uuid(),
  scheduleId: z.string().uuid().nullable().optional(),
  quantity: z.number().positive().max(100).default(1),
  unit: z.string().trim().min(1).max(40).default("serving"),
  date: isoDateSchema.optional(),
  takenAt: z.string().datetime({ offset: true }).optional(),
  status: z.enum(["TAKEN", "SKIPPED"]).default("TAKEN"),
  reason: z.string().trim().max(200).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  clientRequestId: z.string().trim().min(1).max(100),
});

const updateIntakeSchema = z.object({
  quantity: z.number().positive().max(100).optional(),
  unit: z.string().trim().min(1).max(40).optional(),
  status: z.enum(["TAKEN", "SKIPPED"]).optional(),
  reason: z.string().trim().max(200).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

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

function mapSchedule(s: {
  id: string;
  supplementId: string;
  doseQuantity: number;
  doseUnit: string;
  frequency: string;
  weekdays: number[];
  scheduledTime: string;
  startDate: Date;
  endDate: Date | null;
  timezone: string;
  reminderEnabled: boolean;
  isPaused: boolean;
  notes: string | null;
  supplement?: { name: string };
}): ScheduleInput & { notes: string | null; timezone: string } {
  return {
    id: s.id,
    supplementId: s.supplementId,
    supplementName: s.supplement?.name ?? "",
    doseQuantity: s.doseQuantity,
    doseUnit: s.doseUnit,
    frequency: s.frequency as ScheduleInput["frequency"],
    weekdays: s.weekdays,
    scheduledTime: s.scheduledTime,
    startDate: toIsoDate(s.startDate),
    endDate: s.endDate ? toIsoDate(s.endDate) : null,
    reminderEnabled: s.reminderEnabled,
    isPaused: s.isPaused,
    notes: s.notes,
    timezone: s.timezone,
  };
}

export function createSupplementsRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  // ── GET /api/supplements ────────────────────────────────────────────────────
  router.get("/supplements", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const includeInactive = req.query["includeInactive"] === "true";

      const supplements = await withUserDb(
        userId,
        (tx) =>
          tx.supplement.findMany({
            where: {
              userId,
              deletedAt: null,
              ...(includeInactive ? {} : { isActive: true }),
            },
            include: {
              ingredients: { orderBy: { sortOrder: "asc" } },
              schedules: { where: { deletedAt: null }, orderBy: { scheduledTime: "asc" } },
            },
            orderBy: [{ isActive: "desc" }, { name: "asc" }],
          }),
        db
      );

      res.json({
        supplements: supplements.map((s) => {
          const mappedScheds = s.schedules.map((sc) =>
            mapSchedule({ ...sc, supplement: { name: s.name } })
          );
          return {
            id: s.id,
            name: s.name,
            brand: s.brand,
            form: s.form,
            servingSize: s.servingSize,
            startDate: toIsoDate(s.startDate),
            endDate: s.endDate ? toIsoDate(s.endDate) : null,
            isActive: s.isActive,
            servingsRemaining: s.servingsRemaining,
            lowStockThreshold: s.lowStockThreshold,
            linkedGroceryName: s.linkedGroceryName,
            refillStatus: computeSupplementRefillStatus({
              servingsRemaining: s.servingsRemaining,
              lowStockThreshold: s.lowStockThreshold,
              activeSchedules: mappedScheds,
            }),
            notes: s.notes,
            ingredients: s.ingredients,
            schedules: mappedScheds,
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  // ── GET /api/supplements/dashboard?date=YYYY-MM-DD ──────────────────────────
  router.get("/supplements/dashboard", requireAuth, async (req, res, next) => {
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
          const monthStart = `${date.slice(0, 7)}-01`;

          const minDate = weekStart < monthStart ? weekStart : monthStart;

          const [supplements, schedules, intakes] = await Promise.all([
            tx.supplement.findMany({
              where: { userId, deletedAt: null },
              include: { ingredients: { orderBy: { sortOrder: "asc" } } },
              orderBy: { name: "asc" },
            }),
            tx.supplementSchedule.findMany({
              where: { userId, deletedAt: null, supplement: { deletedAt: null, isActive: true } },
              include: { supplement: { select: { name: true } } },
            }),
            tx.supplementIntake.findMany({
              where: {
                userId,
                deletedAt: null,
                logDate: {
                  gte: parseDateStringToUtcDate(minDate),
                  lte: parseDateStringToUtcDate(date > weekEnd ? date : weekEnd),
                },
              },
              include: {
                supplement: {
                  select: {
                    name: true,
                    ingredients: { select: { name: true, amount: true, unit: true } },
                  },
                },
              },
              orderBy: { takenAt: "desc" },
            }),
          ]);

          const mappedSchedules = schedules.map(mapSchedule);
          const mappedIntakes: IntakeInput[] = intakes.map((i) => ({
            id: i.id,
            supplementId: i.supplementId,
            scheduleId: i.scheduleId,
            quantity: i.quantity,
            unit: i.unit,
            logDate: toIsoDate(i.logDate),
            status: i.status,
          }));

          const todayIntakes = mappedIntakes.filter((i) => i.logDate === date);
          const todayDoses = resolveScheduleStatusesForDate(mappedSchedules, todayIntakes, date);

          const weeklyConsistency = computeSupplementConsistency(
            mappedSchedules,
            mappedIntakes,
            weekStart,
            date < weekEnd ? date : weekEnd
          );
          const monthlyConsistency = computeSupplementConsistency(
            mappedSchedules,
            mappedIntakes,
            monthStart,
            date
          );

          const weekTakenIntakes = intakes
            .filter(
              (i) =>
                i.status === "TAKEN" &&
                toIsoDate(i.logDate) >= weekStart &&
                toIsoDate(i.logDate) <= weekEnd
            )
            .map((i) => ({
              supplementName: i.supplement.name,
              quantity: i.quantity,
              ingredients: i.supplement.ingredients,
            }));

          const activeSupps = supplements.filter((s) => s.isActive);
          const ingredientSummary = summarizeSupplementIngredients(
            weekTakenIntakes,
            activeSupps.map((s) => ({ name: s.name, ingredients: s.ingredients }))
          );

          const lowStockSupplements = activeSupps
            .map((s) => {
              const sScheds = mappedSchedules.filter((sc) => sc.supplementId === s.id);
              const refillStatus = computeSupplementRefillStatus({
                servingsRemaining: s.servingsRemaining,
                lowStockThreshold: s.lowStockThreshold,
                activeSchedules: sScheds,
              });
              return {
                id: s.id,
                name: s.name,
                linkedGroceryName: s.linkedGroceryName,
                ...refillStatus,
              };
            })
            .filter((s) => s.isLowStock);

          return {
            date,
            today,
            isEditable: validateEditableDate(date, today).ok,
            activeCount: activeSupps.length,
            inactiveCount: supplements.length - activeSupps.length,
            todayDoses,
            weeklyConsistency,
            monthlyConsistency,
            ingredientSummary,
            lowStockSupplements,
            recentIntakes: intakes.slice(0, 20).map((i) => ({
              id: i.id,
              supplementId: i.supplementId,
              supplementName: i.supplement.name,
              scheduleId: i.scheduleId,
              quantity: i.quantity,
              unit: i.unit,
              logDate: toIsoDate(i.logDate),
              takenAt: i.takenAt.toISOString(),
              status: i.status,
              reason: i.reason,
              notes: i.notes,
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

  // ── GET /api/supplements/:id ────────────────────────────────────────────────
  router.get("/supplements/:id", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid supplement ID");

      const supp = await withUserDb(
        userId,
        (tx) =>
          tx.supplement.findFirst({
            where: { id: id.data, userId, deletedAt: null },
            include: {
              ingredients: { orderBy: { sortOrder: "asc" } },
              schedules: { where: { deletedAt: null }, orderBy: { scheduledTime: "asc" } },
            },
          }),
        db
      );
      if (!supp) throw new AppError(404, "NOT_FOUND", "Supplement not found");

      res.json({
        supplement: {
          ...supp,
          startDate: toIsoDate(supp.startDate),
          endDate: supp.endDate ? toIsoDate(supp.endDate) : null,
          schedules: supp.schedules.map((sc) => mapSchedule({ ...sc, supplement: { name: supp.name } })),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // ── POST /api/supplements ───────────────────────────────────────────────────
  router.post("/supplements", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createSupplementSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid supplement payload", body.error.flatten());
      }

      const created = await withUserDb(
        userId,
        async (tx) => {
          const { timezone, today } = await getTimezoneAndToday(tx, userId);
          const startDateStr = body.data.startDate ?? today;

          const supp = await tx.supplement.create({
            data: {
              userId,
              name: body.data.name,
              brand: body.data.brand ?? null,
              form: body.data.form,
              servingSize: body.data.servingSize,
              startDate: parseDateStringToUtcDate(startDateStr),
              endDate: body.data.endDate ? parseDateStringToUtcDate(body.data.endDate) : null,
              isActive: body.data.isActive,
              servingsRemaining: body.data.servingsRemaining ?? null,
              lowStockThreshold: body.data.lowStockThreshold ?? null,
              linkedGroceryName: body.data.linkedGroceryName ?? null,
              notes: body.data.notes ?? null,
              ingredients: {
                create: body.data.ingredients.map((ing, idx) => ({
                  name: ing.name,
                  amount: ing.amount,
                  unit: ing.unit,
                  dailyValuePct: ing.dailyValuePct ?? null,
                  sortOrder: idx,
                })),
              },
              ...(body.data.schedule
                ? {
                    schedules: {
                      create: {
                        userId,
                        doseQuantity: body.data.schedule.doseQuantity,
                        doseUnit: body.data.schedule.doseUnit,
                        frequency: body.data.schedule.frequency,
                        weekdays: body.data.schedule.weekdays,
                        scheduledTime: body.data.schedule.scheduledTime,
                        startDate: parseDateStringToUtcDate(body.data.schedule.startDate ?? startDateStr),
                        endDate: body.data.schedule.endDate
                          ? parseDateStringToUtcDate(body.data.schedule.endDate)
                          : null,
                        timezone,
                        reminderEnabled: body.data.schedule.reminderEnabled,
                        isPaused: body.data.schedule.isPaused,
                        notes: body.data.schedule.notes ?? null,
                      },
                    },
                  }
                : {}),
            },
            include: {
              ingredients: { orderBy: { sortOrder: "asc" } },
              schedules: { where: { deletedAt: null } },
            },
          });
          return supp;
        },
        db
      );

      res.status(201).json({
        supplement: {
          ...created,
          startDate: toIsoDate(created.startDate),
          endDate: created.endDate ? toIsoDate(created.endDate) : null,
          schedules: created.schedules.map((sc) => mapSchedule({ ...sc, supplement: { name: created.name } })),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // ── PATCH /api/supplements/:id ──────────────────────────────────────────────
  router.patch("/supplements/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid supplement ID");

      const body = updateSupplementSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid supplement update", body.error.flatten());
      }

      const updated = await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.supplement.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Supplement not found");

          if (body.data.ingredients !== undefined) {
            await tx.supplementIngredient.deleteMany({ where: { supplementId: id.data } });
            if (body.data.ingredients.length > 0) {
              await tx.supplementIngredient.createMany({
                data: body.data.ingredients.map((ing, idx) => ({
                  supplementId: id.data,
                  name: ing.name,
                  amount: ing.amount,
                  unit: ing.unit,
                  dailyValuePct: ing.dailyValuePct ?? null,
                  sortOrder: idx,
                })),
              });
            }
          }

          return tx.supplement.update({
            where: { id: id.data },
            data: {
              name: body.data.name,
              brand: body.data.brand,
              form: body.data.form,
              servingSize: body.data.servingSize,
              startDate: body.data.startDate ? parseDateStringToUtcDate(body.data.startDate) : undefined,
              endDate:
                body.data.endDate === undefined
                  ? undefined
                  : body.data.endDate
                    ? parseDateStringToUtcDate(body.data.endDate)
                    : null,
              isActive: body.data.isActive,
              servingsRemaining: body.data.servingsRemaining,
              lowStockThreshold: body.data.lowStockThreshold,
              linkedGroceryName: body.data.linkedGroceryName,
              notes: body.data.notes,
            },
            include: {
              ingredients: { orderBy: { sortOrder: "asc" } },
              schedules: { where: { deletedAt: null } },
            },
          });
        },
        db
      );

      res.json({
        supplement: {
          ...updated,
          startDate: toIsoDate(updated.startDate),
          endDate: updated.endDate ? toIsoDate(updated.endDate) : null,
          schedules: updated.schedules.map((sc) => mapSchedule({ ...sc, supplement: { name: updated.name } })),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // ── DELETE /api/supplements/:id ─────────────────────────────────────────────
  router.delete("/supplements/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid supplement ID");

      await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.supplement.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Supplement not found");

          await tx.supplement.update({
            where: { id: id.data },
            data: { isActive: false, deletedAt: new Date() },
          });
        },
        db
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ── POST /api/supplements/:id/add-to-grocery ────────────────────────────────
  router.post("/supplements/:id/add-to-grocery", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid supplement ID");

      const result = await withUserDb(
        userId,
        async (tx) => {
          const supp = await tx.supplement.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!supp) throw new AppError(404, "NOT_FOUND", "Supplement not found");

          const itemName = (supp.linkedGroceryName?.trim() || supp.name).slice(0, 120);
          const pendingItems = await tx.groceryListItem.findMany({
            where: { userId, status: "PENDING" },
          });
          const existingPending = pendingItems.find(
            (g) => g.name.trim().toLowerCase() === itemName.toLowerCase()
          );
          if (existingPending) {
            return { groceryItem: existingPending, alreadyPending: true };
          }

          const created = await tx.groceryListItem.create({
            data: {
              userId,
              name: itemName,
              category: "SUPPLEMENT",
              quantity: 1,
              unit: "bottle",
              status: "PENDING",
              notes: supp.servingsRemaining !== null
                ? `Refill (${Math.round(supp.servingsRemaining)} servings left)`
                : "Supplement refill",
              clientRequestId: `supp-refill:${supp.id}:${Date.now()}`,
            },
          });
          return { groceryItem: created, alreadyPending: false };
        },
        db
      );

      res.status(result.alreadyPending ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // ── Schedules ───────────────────────────────────────────────────────────────

  router.get("/supplement-schedules", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const rows = await withUserDb(
        userId,
        (tx) =>
          tx.supplementSchedule.findMany({
            where: { userId, deletedAt: null },
            include: { supplement: { select: { name: true } } },
            orderBy: { scheduledTime: "asc" },
          }),
        db
      );
      res.json({ schedules: rows.map(mapSchedule) });
    } catch (err) {
      next(err);
    }
  });

  router.post("/supplement-schedules", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = scheduleBodySchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid schedule payload", body.error.flatten());
      }

      const schedule = await withUserDb(
        userId,
        async (tx) => {
          const { timezone, today } = await getTimezoneAndToday(tx, userId);
          const supp = await tx.supplement.findFirst({
            where: { id: body.data.supplementId, userId, deletedAt: null },
          });
          if (!supp) throw new AppError(404, "NOT_FOUND", "Supplement not found");

          return tx.supplementSchedule.create({
            data: {
              userId,
              supplementId: body.data.supplementId,
              doseQuantity: body.data.doseQuantity,
              doseUnit: body.data.doseUnit,
              frequency: body.data.frequency,
              weekdays: body.data.weekdays,
              scheduledTime: body.data.scheduledTime,
              startDate: parseDateStringToUtcDate(body.data.startDate ?? today),
              endDate: body.data.endDate ? parseDateStringToUtcDate(body.data.endDate) : null,
              timezone,
              reminderEnabled: body.data.reminderEnabled,
              isPaused: body.data.isPaused,
              notes: body.data.notes ?? null,
            },
            include: { supplement: { select: { name: true } } },
          });
        },
        db
      );

      res.status(201).json({ schedule: mapSchedule(schedule) });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/supplement-schedules/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid schedule ID");

      const body = updateScheduleSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid schedule update", body.error.flatten());
      }

      const schedule = await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.supplementSchedule.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Schedule not found");

          return tx.supplementSchedule.update({
            where: { id: id.data },
            data: {
              doseQuantity: body.data.doseQuantity,
              doseUnit: body.data.doseUnit,
              frequency: body.data.frequency,
              weekdays: body.data.weekdays,
              scheduledTime: body.data.scheduledTime,
              startDate: body.data.startDate ? parseDateStringToUtcDate(body.data.startDate) : undefined,
              endDate:
                body.data.endDate === undefined
                  ? undefined
                  : body.data.endDate
                    ? parseDateStringToUtcDate(body.data.endDate)
                    : null,
              reminderEnabled: body.data.reminderEnabled,
              isPaused: body.data.isPaused,
              notes: body.data.notes,
            },
            include: { supplement: { select: { name: true } } },
          });
        },
        db
      );

      res.json({ schedule: mapSchedule(schedule) });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/supplement-schedules/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid schedule ID");

      await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.supplementSchedule.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Schedule not found");

          await tx.supplementSchedule.update({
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

  // ── Intakes ─────────────────────────────────────────────────────────────────

  router.get("/supplement-intakes", requireAuth, async (req, res, next) => {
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

      const intakes = await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getTimezoneAndToday(tx, userId);
          const fromDate = from ?? addDaysToDateString(today, -30);
          const toDate = to ?? today;

          return tx.supplementIntake.findMany({
            where: {
              userId,
              deletedAt: null,
              logDate: {
                gte: parseDateStringToUtcDate(fromDate),
                lte: parseDateStringToUtcDate(toDate),
              },
            },
            include: { supplement: { select: { name: true } } },
            orderBy: { takenAt: "desc" },
          });
        },
        db
      );

      res.json({
        intakes: intakes.map((i) => ({
          id: i.id,
          supplementId: i.supplementId,
          supplementName: i.supplement.name,
          scheduleId: i.scheduleId,
          quantity: i.quantity,
          unit: i.unit,
          logDate: toIsoDate(i.logDate),
          takenAt: i.takenAt.toISOString(),
          status: i.status,
          reason: i.reason,
          notes: i.notes,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/supplement-intakes", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createIntakeSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid intake payload", body.error.flatten());
      }

      const result = await withUserDb(
        userId,
        async (tx) => {
          const { timezone, today } = await getTimezoneAndToday(tx, userId);

          const existing = await tx.supplementIntake.findUnique({
            where: {
              userId_clientRequestId: { userId, clientRequestId: body.data.clientRequestId },
            },
            include: { supplement: { select: { name: true } } },
          });
          if (existing) {
            if (!existing.deletedAt) {
              return {
                intake: {
                  id: existing.id,
                  supplementId: existing.supplementId,
                  supplementName: existing.supplement.name,
                  scheduleId: existing.scheduleId,
                  quantity: existing.quantity,
                  unit: existing.unit,
                  logDate: toIsoDate(existing.logDate),
                  takenAt: existing.takenAt.toISOString(),
                  status: existing.status,
                  reason: existing.reason,
                  notes: existing.notes,
                },
                idempotentReplay: true,
              };
            }
            throw new AppError(
              409,
              "IDEMPOTENT_DELETED",
              "This request ID belongs to a previously deleted supplement intake"
            );
          }

          const supp = await tx.supplement.findFirst({
            where: { id: body.data.supplementId, userId, deletedAt: null },
          });
          if (!supp) throw new AppError(404, "NOT_FOUND", "Supplement not found");

          const takenAt = body.data.takenAt ? new Date(body.data.takenAt) : new Date();
          const logDateStr = body.data.date ?? getLocalDateString(takenAt, timezone);
          const editCheck = validateEditableDate(logDateStr, today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          const created = await tx.supplementIntake.create({
            data: {
              userId,
              supplementId: body.data.supplementId,
              scheduleId: body.data.scheduleId ?? null,
              quantity: body.data.quantity,
              unit: body.data.unit,
              logDate: parseDateStringToUtcDate(logDateStr),
              takenAt,
              status: body.data.status,
              reason: body.data.reason ?? null,
              notes: body.data.notes ?? null,
              source: "MANUAL",
              clientRequestId: body.data.clientRequestId,
            },
            include: { supplement: { select: { name: true } } },
          });

          // Decrement tracked bottle servingsRemaining when TAKEN
          let updatedServingsRemaining: number | null = supp.servingsRemaining;
          if (body.data.status === "TAKEN" && supp.servingsRemaining !== null) {
            updatedServingsRemaining = Math.max(
              0,
              Number((supp.servingsRemaining - body.data.quantity).toFixed(2))
            );
            await tx.supplement.update({
              where: { id: supp.id },
              data: { servingsRemaining: updatedServingsRemaining },
            });
          }

          return {
            intake: {
              id: created.id,
              supplementId: created.supplementId,
              supplementName: created.supplement.name,
              scheduleId: created.scheduleId,
              quantity: created.quantity,
              unit: created.unit,
              logDate: toIsoDate(created.logDate),
              takenAt: created.takenAt.toISOString(),
              status: created.status,
              reason: created.reason,
              notes: created.notes,
            },
            servingsRemaining: updatedServingsRemaining,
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

  router.patch("/supplement-intakes/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid intake ID");

      const body = updateIntakeSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid intake update", body.error.flatten());
      }

      const updated = await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getTimezoneAndToday(tx, userId);
          const existing = await tx.supplementIntake.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Intake record not found");

          const editCheck = validateEditableDate(toIsoDate(existing.logDate), today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          const saved = await tx.supplementIntake.update({
            where: { id: id.data },
            data: {
              quantity: body.data.quantity,
              unit: body.data.unit,
              status: body.data.status,
              reason: body.data.reason,
              notes: body.data.notes,
            },
            include: { supplement: { select: { name: true } } },
          });

          const prevTakenQty = existing.status === "TAKEN" ? existing.quantity : 0;
          const nextTakenQty = saved.status === "TAKEN" ? saved.quantity : 0;
          const delta = nextTakenQty - prevTakenQty;
          if (delta !== 0) {
            const supp = await tx.supplement.findFirst({
              where: { id: existing.supplementId, userId, deletedAt: null },
            });
            if (supp && supp.servingsRemaining !== null) {
              await tx.supplement.update({
                where: { id: supp.id },
                data: {
                  servingsRemaining: Math.max(
                    0,
                    Number((supp.servingsRemaining - delta).toFixed(2))
                  ),
                },
              });
            }
          }

          return saved;
        },
        db
      );

      res.json({
        intake: {
          id: updated.id,
          supplementId: updated.supplementId,
          supplementName: updated.supplement.name,
          scheduleId: updated.scheduleId,
          quantity: updated.quantity,
          unit: updated.unit,
          logDate: toIsoDate(updated.logDate),
          takenAt: updated.takenAt.toISOString(),
          status: updated.status,
          reason: updated.reason,
          notes: updated.notes,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/supplement-intakes/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid intake ID");

      await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getTimezoneAndToday(tx, userId);
          const existing = await tx.supplementIntake.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Intake record not found");

          const editCheck = validateEditableDate(toIsoDate(existing.logDate), today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          await tx.supplementIntake.update({
            where: { id: id.data },
            data: { deletedAt: new Date() },
          });

          if (existing.status === "TAKEN") {
            const supp = await tx.supplement.findFirst({
              where: { id: existing.supplementId, userId, deletedAt: null },
            });
            if (supp && supp.servingsRemaining !== null) {
              await tx.supplement.update({
                where: { id: supp.id },
                data: {
                  servingsRemaining: Number(
                    (supp.servingsRemaining + existing.quantity).toFixed(2)
                  ),
                },
              });
            }
          }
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
