import type { Prisma, PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import {
  computeProteinValueAndPriceHistory,
  summarizeMonthlyExpenses,
  type ExpenseCategoryKey,
} from "../domain/expenses.js";
import {
  DEFAULT_TIMEZONE,
  getLocalDateString,
  parseDateStringToUtcDate,
  validateEditableDate,
} from "../domain/habits.js";
import {
  classifyStockAlerts,
  computeCurrentStock,
  convertCompatibleUnit,
  extractActiveExpiryDates,
  normalizeUnitKey,
  predictDepletion,
} from "../domain/inventory.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

const uuidSchema = z.string().uuid("Invalid ID");
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD");

const FOOD_CATEGORIES = [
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
] as const;

const EXPENSE_CATEGORIES = [
  "GROCERIES",
  "PG_MESS",
  "EATING_OUT",
  "SUPPLEMENTS",
  "PROTEIN_STAPLES",
  "FRUITS_VEG",
  "DAIRY",
  "OTHER",
] as const;

const createInventoryItemSchema = z.object({
  foodId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(100),
  category: z.enum(FOOD_CATEGORIES).default("OTHER"),
  unit: z.string().trim().min(1).max(30).default("g"),
  lowStockThreshold: z.number().min(0).max(100000).nullable().optional(),
  autoDeductOnMeal: z.boolean().default(false),
  notes: z.string().trim().max(300).nullable().optional(),
  initialQuantity: z.number().positive().max(100000).optional(),
  initialExpiryDate: isoDateSchema.nullable().optional(),
  clientRequestId: z.string().trim().min(1).max(100).optional(),
});

const updateInventoryItemSchema = z.object({
  foodId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(100).optional(),
  category: z.enum(FOOD_CATEGORIES).optional(),
  unit: z.string().trim().min(1).max(30).optional(),
  lowStockThreshold: z.number().min(0).max(100000).nullable().optional(),
  autoDeductOnMeal: z.boolean().optional(),
  isActive: z.boolean().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

const createLedgerEntrySchema = z.object({
  entryType: z.enum(["PURCHASE", "CONSUMPTION", "ADJUSTMENT", "EXPIRED_WASTE"]),
  quantity: z.number().refine((n) => Number.isFinite(n) && n !== 0 && Math.abs(n) <= 100000, {
    message: "Quantity must be non-zero",
  }),
  date: isoDateSchema.optional(),
  expiryDate: isoDateSchema.nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  clientRequestId: z.string().trim().min(1).max(100),
});

const createGrocerySchema = z.object({
  inventoryItemId: z.string().uuid().nullable().optional(),
  foodId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(1).max(100),
  category: z.enum(FOOD_CATEGORIES).default("OTHER"),
  quantity: z.number().positive().max(100000),
  unit: z.string().trim().min(1).max(30).default("g"),
  estimatedCostInr: z.number().min(0).max(1000000).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  clientRequestId: z.string().trim().min(1).max(100),
});

const updateGrocerySchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  quantity: z.number().positive().max(100000).optional(),
  unit: z.string().trim().min(1).max(30).optional(),
  estimatedCostInr: z.number().min(0).max(1000000).nullable().optional(),
  status: z.enum(["PENDING", "PURCHASED", "DISMISSED"]).optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

const purchaseGrocerySchema = z.object({
  actualQuantity: z.number().positive().max(100000).optional(),
  expiryDate: isoDateSchema.nullable().optional(),
  amountInr: z.number().positive().max(1000000).nullable().optional(),
  expenseCategory: z.enum(EXPENSE_CATEGORIES).default("GROCERIES"),
  vendor: z.string().trim().max(80).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  clientRequestId: z.string().trim().min(1).max(100),
});

const createExpenseSchema = z.object({
  date: isoDateSchema.optional(),
  amountInr: z.number().positive("Amount must be positive").max(1000000),
  category: z.enum(EXPENSE_CATEGORIES),
  itemName: z.string().trim().min(1).max(120),
  vendor: z.string().trim().max(80).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  clientRequestId: z.string().trim().min(1).max(100),
});

const updateExpenseSchema = createExpenseSchema.omit({ clientRequestId: true }).partial();

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

async function getContext(tx: Prisma.TransactionClient, userId: string) {
  const profile = await tx.userProfile.findUnique({
    where: { userId },
    select: { timezone: true, monthlyFoodBudgetInr: true },
  });
  const timezone = profile?.timezone || DEFAULT_TIMEZONE;
  return {
    timezone,
    today: getLocalDateString(new Date(), timezone),
    monthlyFoodBudgetInr: profile?.monthlyFoodBudgetInr ?? null,
  };
}

export function createInventoryRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  // ── GET /api/inventory ──────────────────────────────────────────────────────
  router.get("/inventory", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const data = await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getContext(tx, userId);
          const items = await tx.inventoryItem.findMany({
            where: { userId, deletedAt: null },
            include: {
              food: { select: { name: true, basis: true } },
              ledgerEntries: { orderBy: { occurredAt: "desc" } },
            },
            orderBy: [{ isActive: "desc" }, { name: "asc" }],
          });

          const enriched = items.map((item) => {
            const mappedLedger = item.ledgerEntries.map((e) => ({
              entryType: e.entryType,
              quantityDelta: e.quantityDelta,
              logDate: toIsoDate(e.logDate),
              occurredAt: e.occurredAt,
              expiryDate: e.expiryDate ? toIsoDate(e.expiryDate) : null,
            }));

            const { rawBalance, clampedStock } = computeCurrentStock(mappedLedger);
            const expiryDates = extractActiveExpiryDates(mappedLedger);
            const alerts = classifyStockAlerts(
              { lowStockThreshold: item.lowStockThreshold },
              clampedStock,
              expiryDates,
              today
            );
            const depletionEstimate = predictDepletion(mappedLedger, clampedStock, today, 14);

            return {
              id: item.id,
              foodId: item.foodId,
              foodName: item.food?.name ?? null,
              name: item.name,
              category: item.category,
              unit: item.unit,
              lowStockThreshold: item.lowStockThreshold,
              autoDeductOnMeal: item.autoDeductOnMeal,
              isActive: item.isActive,
              notes: item.notes,
              currentStock: clampedStock,
              rawBalance,
              alerts,
              depletionEstimate,
            };
          });

          return { today, items: enriched };
        },
        db
      );

      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  // ── POST /api/inventory ─────────────────────────────────────────────────────
  router.post("/inventory", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createInventoryItemSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid inventory item", body.error.flatten());
      }

      const item = await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getContext(tx, userId);
          const created = await tx.inventoryItem.create({
            data: {
              userId,
              foodId: body.data.foodId ?? null,
              name: body.data.name,
              category: body.data.category,
              unit: body.data.unit,
              lowStockThreshold: body.data.lowStockThreshold ?? null,
              autoDeductOnMeal: body.data.autoDeductOnMeal,
              notes: body.data.notes ?? null,
            },
          });

          if (body.data.initialQuantity && body.data.initialQuantity > 0) {
            await tx.inventoryLedgerEntry.create({
              data: {
                userId,
                inventoryItemId: created.id,
                entryType: "PURCHASE",
                quantityDelta: body.data.initialQuantity,
                unit: created.unit,
                logDate: parseDateStringToUtcDate(today),
                expiryDate: body.data.initialExpiryDate
                  ? parseDateStringToUtcDate(body.data.initialExpiryDate)
                  : null,
                source: "MANUAL",
                clientRequestId: body.data.clientRequestId ?? `init:${created.id}`,
                notes: "Initial stock",
              },
            });
          }

          return created;
        },
        db
      );

      res.status(201).json({ item });
    } catch (err) {
      next(err);
    }
  });

  // ── PUT /api/inventory/:id ──────────────────────────────────────────────────
  router.put("/inventory/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid item ID");

      const body = updateInventoryItemSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid inventory update", body.error.flatten());
      }

      const item = await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.inventoryItem.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Inventory item not found");

          const nextUnit = body.data.unit ? normalizeUnitKey(body.data.unit) : existing.unit;
          if (body.data.unit && nextUnit !== existing.unit) {
            const factor = convertCompatibleUnit(1, existing.unit, nextUnit);
            if (factor !== null && factor !== 1) {
              const existingEntries = await tx.inventoryLedgerEntry.findMany({
                where: { userId, inventoryItemId: id.data },
                select: { id: true, quantityDelta: true },
              });
              for (const entry of existingEntries) {
                const converted = convertCompatibleUnit(entry.quantityDelta, existing.unit, nextUnit);
                if (converted !== null) {
                  await tx.inventoryLedgerEntry.update({
                    where: { id: entry.id },
                    data: { quantityDelta: converted, unit: nextUnit },
                  });
                }
              }
            }
          }

          return tx.inventoryItem.update({
            where: { id: id.data },
            data: {
              ...body.data,
              unit: body.data.unit ? nextUnit : undefined,
            },
          });
        },
        db
      );

      res.json({ item });
    } catch (err) {
      next(err);
    }
  });

  // ── DELETE /api/inventory/:id ───────────────────────────────────────────────
  router.delete("/inventory/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid item ID");

      await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.inventoryItem.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Inventory item not found");

          await tx.inventoryItem.update({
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

  // ── GET /api/inventory/:id/ledger ───────────────────────────────────────────
  router.get("/inventory/:id/ledger", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid item ID");

      const entries = await withUserDb(
        userId,
        async (tx) => {
          const item = await tx.inventoryItem.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!item) throw new AppError(404, "NOT_FOUND", "Inventory item not found");

          return tx.inventoryLedgerEntry.findMany({
            where: { userId, inventoryItemId: id.data },
            orderBy: { occurredAt: "desc" },
            take: 50,
          });
        },
        db
      );

      res.json({
        entries: entries.map((e) => ({
          id: e.id,
          entryType: e.entryType,
          quantityDelta: e.quantityDelta,
          unit: e.unit,
          logDate: toIsoDate(e.logDate),
          expiryDate: e.expiryDate ? toIsoDate(e.expiryDate) : null,
          source: e.source,
          notes: e.notes,
          occurredAt: e.occurredAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // ── POST /api/inventory/:id/ledger ──────────────────────────────────────────
  router.post("/inventory/:id/ledger", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid item ID");

      const body = createLedgerEntrySchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid ledger entry", body.error.flatten());
      }

      const result = await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getContext(tx, userId);

          const existing = await tx.inventoryLedgerEntry.findUnique({
            where: {
              userId_clientRequestId: { userId, clientRequestId: body.data.clientRequestId },
            },
          });
          if (existing) {
            return { entry: existing, idempotentReplay: true };
          }

          const item = await tx.inventoryItem.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!item) throw new AppError(404, "NOT_FOUND", "Inventory item not found");

          const logDateStr = body.data.date ?? today;
          const editCheck = validateEditableDate(logDateStr, today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          const absQty = Math.abs(body.data.quantity);
          const quantityDelta =
            body.data.entryType === "PURCHASE"
              ? absQty
              : body.data.entryType === "CONSUMPTION" || body.data.entryType === "EXPIRED_WASTE"
                ? -absQty
                : body.data.quantity; // ADJUSTMENT can be + or -

          const created = await tx.inventoryLedgerEntry.create({
            data: {
              userId,
              inventoryItemId: id.data,
              entryType: body.data.entryType,
              quantityDelta,
              unit: item.unit,
              logDate: parseDateStringToUtcDate(logDateStr),
              expiryDate: body.data.expiryDate
                ? parseDateStringToUtcDate(body.data.expiryDate)
                : null,
              source: "MANUAL",
              clientRequestId: body.data.clientRequestId,
              notes: body.data.notes ?? null,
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

  // ── Grocery List ────────────────────────────────────────────────────────────

  router.get("/grocery-list", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const items = await withUserDb(
        userId,
        (tx) =>
          tx.groceryListItem.findMany({
            where: { userId },
            orderBy: [{ status: "asc" }, { createdAt: "desc" }],
          }),
        db
      );
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  router.post("/grocery-list", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createGrocerySchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid grocery item", body.error.flatten());
      }

      const result = await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.groceryListItem.findUnique({
            where: {
              userId_clientRequestId: { userId, clientRequestId: body.data.clientRequestId },
            },
          });
          if (existing) return { item: existing, idempotentReplay: true };

          const created = await tx.groceryListItem.create({
            data: {
              userId,
              inventoryItemId: body.data.inventoryItemId ?? null,
              foodId: body.data.foodId ?? null,
              name: body.data.name,
              category: body.data.category,
              quantity: body.data.quantity,
              unit: body.data.unit,
              estimatedCostInr: body.data.estimatedCostInr ?? null,
              notes: body.data.notes ?? null,
              clientRequestId: body.data.clientRequestId,
            },
          });
          return { item: created, idempotentReplay: false };
        },
        db
      );

      res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.put("/grocery-list/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid grocery ID");

      const body = updateGrocerySchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid grocery update", body.error.flatten());
      }

      const item = await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.groceryListItem.findFirst({
            where: { id: id.data, userId },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Grocery item not found");
          return tx.groceryListItem.update({
            where: { id: id.data },
            data: body.data,
          });
        },
        db
      );

      res.json({ item });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/grocery-list/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid grocery ID");

      await withUserDb(
        userId,
        async (tx) => {
          const existing = await tx.groceryListItem.findFirst({
            where: { id: id.data, userId },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Grocery item not found");
          await tx.groceryListItem.delete({ where: { id: id.data } });
        },
        db
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post("/grocery-list/from-alerts", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const added = await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getContext(tx, userId);
          const [invItems, pendingGroceries] = await Promise.all([
            tx.inventoryItem.findMany({
              where: { userId, isActive: true, deletedAt: null },
              include: { ledgerEntries: true },
            }),
            tx.groceryListItem.findMany({
              where: { userId, status: "PENDING" },
              select: { inventoryItemId: true, name: true },
            }),
          ]);

          const pendingInvIds = new Set(
            pendingGroceries.map((g) => g.inventoryItemId).filter(Boolean)
          );
          const createdItems = [];

          for (const inv of invItems) {
            if (pendingInvIds.has(inv.id)) continue;
            const { clampedStock } = computeCurrentStock(inv.ledgerEntries);
            const expiryDates = extractActiveExpiryDates(
              inv.ledgerEntries.map((e) => ({
                entryType: e.entryType,
                quantityDelta: e.quantityDelta,
                logDate: toIsoDate(e.logDate),
                occurredAt: e.occurredAt,
                expiryDate: e.expiryDate ? toIsoDate(e.expiryDate) : null,
              }))
            );
            const alerts = classifyStockAlerts(
              { lowStockThreshold: inv.lowStockThreshold },
              clampedStock,
              expiryDates,
              today
            );

            if (alerts.lowStock || alerts.expiringSoon || alerts.expired) {
              const gItem = await tx.groceryListItem.create({
                data: {
                  userId,
                  inventoryItemId: inv.id,
                  foodId: inv.foodId,
                  name: inv.name,
                  category: inv.category,
                  quantity: Math.max(1, inv.lowStockThreshold ?? 1),
                  unit: inv.unit,
                  status: "PENDING",
                  clientRequestId: `alert:${inv.id}:${today}:${Date.now()}`,
                },
              });
              createdItems.push(gItem);
            }
          }

          return createdItems;
        },
        db
      );

      res.status(201).json({ addedCount: added.length, items: added });
    } catch (err) {
      next(err);
    }
  });

  // ── Smart Auto-Grocery Planner (Low Stock + PG Mess Menu / Recipes) ────────
  router.post(
    "/grocery-list/generate-from-plan",
    requireAuth,
    requireCsrf,
    async (req, res, next) => {
      try {
        const userId = req.auth!.user.id;
        const result = await withUserDb(
          userId,
          async (tx) => {
            const { today } = await getContext(tx, userId);
            const [invItems, pendingGroceries, recipes] = await Promise.all([
              tx.inventoryItem.findMany({
                where: { userId, isActive: true, deletedAt: null },
                include: { ledgerEntries: true },
              }),
              tx.groceryListItem.findMany({
                where: { userId, status: "PENDING" },
                select: { inventoryItemId: true, foodId: true, name: true },
              }),
              typeof tx.recipe?.findMany === "function"
                ? tx.recipe.findMany({
                    where: { userId },
                    include: {
                      ingredients: {
                        include: {
                          food: { select: { id: true, name: true, category: true, basis: true } },
                        },
                      },
                    },
                  })
                : Promise.resolve([]),
            ]);

            const pendingInvIds = new Set(
              pendingGroceries.map((g) => g.inventoryItemId).filter(Boolean)
            );
            const pendingFoodIds = new Set(
              pendingGroceries.map((g) => g.foodId).filter(Boolean)
            );
            const pendingNames = new Set(
              pendingGroceries.map((g) => g.name.trim().toLowerCase())
            );

            const stockByFoodId = new Map<string, number>();
            const createdItems = [];
            const sources: Array<{ name: string; reason: string }> = [];

            // 1. Low stock or expiring pantry items
            for (const inv of invItems) {
              const { clampedStock } = computeCurrentStock(inv.ledgerEntries);
              if (inv.foodId) {
                stockByFoodId.set(inv.foodId, (stockByFoodId.get(inv.foodId) ?? 0) + clampedStock);
              }
              if (pendingInvIds.has(inv.id) || pendingNames.has(inv.name.trim().toLowerCase())) {
                continue;
              }
              const expiryDates = extractActiveExpiryDates(
                inv.ledgerEntries.map((e) => ({
                  entryType: e.entryType,
                  quantityDelta: e.quantityDelta,
                  logDate: toIsoDate(e.logDate),
                  occurredAt: e.occurredAt,
                  expiryDate: e.expiryDate ? toIsoDate(e.expiryDate) : null,
                }))
              );
              const alerts = classifyStockAlerts(
                { lowStockThreshold: inv.lowStockThreshold },
                clampedStock,
                expiryDates,
                today
              );

              if (alerts.lowStock || alerts.expiringSoon || alerts.expired) {
                const gItem = await tx.groceryListItem.create({
                  data: {
                    userId,
                    inventoryItemId: inv.id,
                    foodId: inv.foodId,
                    name: inv.name,
                    category: inv.category,
                    quantity: Math.max(1, inv.lowStockThreshold ?? 1),
                    unit: inv.unit,
                    status: "PENDING",
                    notes: alerts.lowStock ? "Low pantry stock" : "Replacing expiring stock",
                    clientRequestId: `plan-inv:${inv.id}:${today}:${Date.now()}`,
                  },
                });
                createdItems.push(gItem);
                pendingInvIds.add(inv.id);
                if (inv.foodId) pendingFoodIds.add(inv.foodId);
                pendingNames.add(inv.name.trim().toLowerCase());
                sources.push({ name: inv.name, reason: "Low / expiring stock" });
              }
            }

            // 2. Ingredients from user's saved PG-room recipes that are currently out of stock
            for (const recipe of recipes) {
              for (const ing of recipe.ingredients) {
                if (!ing.food) continue;
                const keyName = ing.food.name.trim().toLowerCase();
                const inStock = stockByFoodId.get(ing.food.id) ?? 0;
                if (inStock > 0 || pendingFoodIds.has(ing.food.id) || pendingNames.has(keyName)) {
                  continue;
                }
                const gItem = await tx.groceryListItem.create({
                  data: {
                    userId,
                    foodId: ing.food.id,
                    name: ing.food.name,
                    category: ing.food.category,
                    quantity: Math.max(100, Math.round(ing.quantity * 3)),
                    unit: ing.food.basis === "ML" ? "ml" : "g",
                    status: "PENDING",
                    notes: `Needed for recipe: ${recipe.name}`,
                    clientRequestId: `plan-recipe:${ing.food.id}:${today}:${Date.now()}`,
                  },
                });
                createdItems.push(gItem);
                pendingFoodIds.add(ing.food.id);
                pendingNames.add(keyName);
                sources.push({ name: ing.food.name, reason: `Recipe: ${recipe.name}` });
              }
            }

            return { addedCount: createdItems.length, items: createdItems, sources };
          },
          db
        );

        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    }
  );

  // ── Protein Value (₹ / protein) & Item Price History ───────────────────────
  router.get("/inventory/value-insights", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const insights = await withUserDb(
        userId,
        async (tx) => {
          const expenses = await tx.expenseEntry.findMany({
            where: { userId, deletedAt: null },
            orderBy: [{ logDate: "desc" }, { purchasedAt: "desc" }],
            take: 150,
            include: {
              ledgerEntries: {
                include: {
                  inventoryItem: {
                    include: {
                      food: {
                        include: {
                          nutrients: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          });

          const mapped = expenses.map((exp) => {
            const purchaseLedger = exp.ledgerEntries.find((l) => l.quantityDelta > 0) ?? null;
            const food = purchaseLedger?.inventoryItem?.food ?? null;
            const proteinVal =
              food?.nutrients.find((n) => n.nutrientKey === "protein")?.amountPer100 ?? null;

            return {
              id: exp.id,
              logDate: toIsoDate(exp.logDate),
              itemName: exp.itemName,
              amountInr: exp.amountInr,
              category: exp.category as ExpenseCategoryKey,
              vendor: exp.vendor,
              linkedQuantity: purchaseLedger ? purchaseLedger.quantityDelta : null,
              linkedUnit: purchaseLedger ? purchaseLedger.unit : null,
              proteinPer100: proteinVal,
              foodBasis: food ? (food.basis as "G" | "ML") : null,
            };
          });

          return computeProteinValueAndPriceHistory(mapped);
        },
        db
      );

      res.json(insights);
    } catch (err) {
      next(err);
    }
  });

  // ── Atomic Grocery Purchase -> Inventory PURCHASE + optional ExpenseEntry ───
  router.post("/grocery-list/:id/purchase", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid grocery ID");

      const body = purchaseGrocerySchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid purchase payload", body.error.flatten());
      }

      const result = await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getContext(tx, userId);
          const grocery = await tx.groceryListItem.findFirst({
            where: { id: id.data, userId },
          });
          if (!grocery) throw new AppError(404, "NOT_FOUND", "Grocery item not found");

          if (grocery.status === "PURCHASED") {
            return { item: grocery, idempotentReplay: true };
          }

          const logDateObj = parseDateStringToUtcDate(today);
          const purchaseQty = body.data.actualQuantity ?? grocery.quantity;

          // 1. Optional ExpenseEntry
          let expenseId: string | null = null;
          if (body.data.amountInr && body.data.amountInr > 0) {
            const exp = await tx.expenseEntry.create({
              data: {
                userId,
                logDate: logDateObj,
                amountInr: body.data.amountInr,
                category: body.data.expenseCategory,
                itemName: grocery.name,
                vendor: body.data.vendor ?? null,
                notes: body.data.notes ?? null,
                source: "MANUAL",
                clientRequestId: `grocery-exp:${body.data.clientRequestId}`,
              },
            });
            expenseId = exp.id;
          }

          // 2. Ensure InventoryItem exists (create if grocery item wasn't linked)
          let inventoryItemId = grocery.inventoryItemId;
          let targetUnit = normalizeUnitKey(grocery.unit);
          if (!inventoryItemId) {
            const newInv = await tx.inventoryItem.create({
              data: {
                userId,
                foodId: grocery.foodId,
                name: grocery.name,
                category: grocery.category,
                unit: targetUnit,
              },
            });
            inventoryItemId = newInv.id;
          } else {
            const linkedInv = await tx.inventoryItem.findFirst({
              where: { id: inventoryItemId, userId },
              select: { unit: true },
            });
            if (linkedInv?.unit) {
              targetUnit = normalizeUnitKey(linkedInv.unit);
            }
          }

          const convertedQty =
            convertCompatibleUnit(purchaseQty, grocery.unit, targetUnit) ?? purchaseQty;

          // 3. Append PURCHASE ledger entry in the inventory item's unit
          const ledgerEntry = await tx.inventoryLedgerEntry.create({
            data: {
              userId,
              inventoryItemId,
              entryType: "PURCHASE",
              quantityDelta: convertedQty,
              unit: targetUnit,
              logDate: logDateObj,
              expiryDate: body.data.expiryDate
                ? parseDateStringToUtcDate(body.data.expiryDate)
                : null,
              expenseId,
              source: "MANUAL",
              clientRequestId: `grocery-pur:${body.data.clientRequestId}`,
              notes: body.data.notes ?? "Purchased from grocery list",
            },
          });

          // 4. Mark grocery item PURCHASED
          const updatedGrocery = await tx.groceryListItem.update({
            where: { id: grocery.id },
            data: { status: "PURCHASED", inventoryItemId },
          });

          return {
            item: updatedGrocery,
            ledgerEntry,
            expenseId,
            idempotentReplay: false,
          };
        },
        db
      );

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // ── Expenses ────────────────────────────────────────────────────────────────

  router.get("/expenses", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const monthParam = typeof req.query["month"] === "string" ? req.query["month"] : undefined;

      const data = await withUserDb(
        userId,
        async (tx) => {
          const { today, monthlyFoodBudgetInr } = await getContext(tx, userId);
          const month = monthParam && /^\d{4}-\d{2}$/.test(monthParam)
            ? monthParam
            : today.slice(0, 7);

          const start = `${month}-01`;
          const [yr, mo] = month.split("-").map(Number) as [number, number];
          const lastDay = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
          const end = `${month}-${String(lastDay).padStart(2, "0")}`;

          const entries = await tx.expenseEntry.findMany({
            where: {
              userId,
              deletedAt: null,
              logDate: {
                gte: parseDateStringToUtcDate(start),
                lte: parseDateStringToUtcDate(end),
              },
            },
            orderBy: [{ logDate: "desc" }, { purchasedAt: "desc" }],
          });

          const summary = summarizeMonthlyExpenses(
            entries.map((e) => ({
              amountInr: e.amountInr,
              category: e.category as ExpenseCategoryKey,
            })),
            monthlyFoodBudgetInr
          );

          return {
            month,
            today,
            summary,
            entries: entries.map((e) => ({
              id: e.id,
              logDate: toIsoDate(e.logDate),
              purchasedAt: e.purchasedAt.toISOString(),
              amountInr: e.amountInr,
              category: e.category,
              itemName: e.itemName,
              vendor: e.vendor,
              notes: e.notes,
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

  router.post("/expenses", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = createExpenseSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid expense payload", body.error.flatten());
      }

      const result = await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getContext(tx, userId);

          const existing = await tx.expenseEntry.findUnique({
            where: {
              userId_clientRequestId: { userId, clientRequestId: body.data.clientRequestId },
            },
          });
          if (existing) {
            if (!existing.deletedAt) {
              return { entry: existing, idempotentReplay: true };
            }
            throw new AppError(409, "IDEMPOTENT_DELETED", "This request ID belongs to a previously deleted expense");
          }

          const logDateStr = body.data.date ?? today;
          const editCheck = validateEditableDate(logDateStr, today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          const created = await tx.expenseEntry.create({
            data: {
              userId,
              logDate: parseDateStringToUtcDate(logDateStr),
              amountInr: Number(body.data.amountInr.toFixed(2)),
              category: body.data.category,
              itemName: body.data.itemName,
              vendor: body.data.vendor ?? null,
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

  router.put("/expenses/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid expense ID");

      const body = updateExpenseSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid expense update", body.error.flatten());
      }

      const entry = await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getContext(tx, userId);
          const existing = await tx.expenseEntry.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Expense not found");

          const editCheck = validateEditableDate(toIsoDate(existing.logDate), today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          if (body.data.date) {
            const newDateCheck = validateEditableDate(body.data.date, today);
            if (!newDateCheck.ok) throw new AppError(400, newDateCheck.code, newDateCheck.message);
          }

          return tx.expenseEntry.update({
            where: { id: id.data },
            data: {
              logDate: body.data.date ? parseDateStringToUtcDate(body.data.date) : undefined,
              amountInr: body.data.amountInr,
              category: body.data.category,
              itemName: body.data.itemName,
              vendor: body.data.vendor,
              notes: body.data.notes,
            },
          });
        },
        db
      );

      res.json({ entry });
    } catch (err) {
      next(err);
    }
  });

  router.delete("/expenses/:id", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const id = uuidSchema.safeParse(req.params["id"]);
      if (!id.success) throw new AppError(400, "VALIDATION_ERROR", "Invalid expense ID");

      await withUserDb(
        userId,
        async (tx) => {
          const { today } = await getContext(tx, userId);
          const existing = await tx.expenseEntry.findFirst({
            where: { id: id.data, userId, deletedAt: null },
          });
          if (!existing) throw new AppError(404, "NOT_FOUND", "Expense not found");

          const editCheck = validateEditableDate(toIsoDate(existing.logDate), today);
          if (!editCheck.ok) throw new AppError(400, editCheck.code, editCheck.message);

          await tx.expenseEntry.update({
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
