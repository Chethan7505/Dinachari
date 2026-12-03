/**
 * Append-only Meal-to-Inventory deduction & reversal helpers.
 * - Only deducts when an active InventoryItem is linked to the MealItem's foodId,
 *   has `autoDeductOnMeal = true`, and has a compatible unit (`g` for G, `ml` for ML).
 * - Deduplicated per `mealItemId` so a meal item can never deduct stock twice.
 * - Reversals append a compensating `ADJUSTMENT` entry so the ledger stays append-only.
 */

import type { Prisma } from "@prisma/client";
import { parseDateStringToUtcDate } from "../domain/habits.js";

export interface ServingForConversion {
  label: string;
  amountInBasis: number;
}

/**
 * Converts a meal item's basis amount (in G or ML) to the linked inventory item's unit.
 * Supports:
 * - Exact basis match (`g`/`gram`/`grams` <-> `G`, `ml`/`millilitre` <-> `ML`)
 * - Metric scaling (`kg` <-> `G` / 1000, `l`/`litre`/`liter` <-> `ML` / 1000)
 * - Serving-based match (e.g., inventory unit `egg`/`pcs`/`scoop`/`pack` matching a FoodServing label)
 * Returns null if units are incompatible.
 */
export function convertMealAmountToInventoryUnit(
  amountInBasis: number,
  foodBasis: string,
  itemUnit: string,
  servings: ReadonlyArray<ServingForConversion> = []
): number | null {
  const u = itemUnit.trim().toLowerCase();
  const b = foodBasis.trim().toUpperCase();

  if (b === "G") {
    if (u === "g" || u === "gm" || u === "gms" || u === "gram" || u === "grams") {
      return Number(amountInBasis.toFixed(3));
    }
    if (u === "kg" || u === "kgs" || u === "kilogram" || u === "kilograms") {
      return Number((amountInBasis / 1000).toFixed(4));
    }
  } else if (b === "ML") {
    if (u === "ml" || u === "millilitre" || u === "milliliter" || u === "millilitres") {
      return Number(amountInBasis.toFixed(3));
    }
    if (u === "l" || u === "lt" || u === "ltr" || u === "litre" || u === "liter" || u === "litres" || u === "liters") {
      return Number((amountInBasis / 1000).toFixed(4));
    }
  }

  // Try matching against known servings on the food (e.g. "1 egg", "1 scoop", "1 piece")
  const singularUnit = u.replace(/s$/, "");
  const pieceLike = new Set(["pc", "pcs", "piece", "pieces", "unit", "units", "count", "item", "serving", "servings"]);

  for (const s of servings) {
    if (s.amountInBasis <= 0) continue;
    const lbl = s.label.trim().toLowerCase();
    const matchesLabel =
      lbl === u ||
      lbl.includes(singularUnit) ||
      (pieceLike.has(u) &&
        (lbl.startsWith("1 ") ||
          lbl.includes("piece") ||
          lbl.includes("egg") ||
          lbl.includes("banana") ||
          lbl.includes("fruit") ||
          lbl.includes("roti") ||
          lbl.includes("slice") ||
          lbl.includes("scoop")));
    if (matchesLabel) {
      return Number((amountInBasis / s.amountInBasis).toFixed(3));
    }
  }

  return null;
}

export async function deductInventoryForMealItems(
  tx: Prisma.TransactionClient,
  userId: string,
  mealItems: ReadonlyArray<{
    id: string;
    foodId: string;
    amountInBasis: number;
    basisUnit: string;
  }>,
  logDateStr: string
): Promise<void> {
  // Guard for unit-test mock DBs that don't stub inventory models
  const txAny = tx as unknown as {
    inventoryItem?: Prisma.TransactionClient["inventoryItem"];
    inventoryLedgerEntry?: Prisma.TransactionClient["inventoryLedgerEntry"];
    foodServing?: Prisma.TransactionClient["foodServing"];
  };
  if (!txAny.inventoryItem || !txAny.inventoryLedgerEntry || mealItems.length === 0) {
    return;
  }

  const foodIds = [...new Set(mealItems.map((m) => m.foodId))];
  const [linkedItems, foodServings] = await Promise.all([
    txAny.inventoryItem.findMany({
      where: {
        userId,
        foodId: { in: foodIds },
        autoDeductOnMeal: true,
        isActive: true,
        deletedAt: null,
      },
    }),
    typeof txAny.foodServing?.findMany === "function"
      ? txAny.foodServing.findMany({
          where: { foodId: { in: foodIds } },
          select: { foodId: true, label: true, amountInBasis: true },
        })
      : Promise.resolve([]),
  ]);

  if (linkedItems.length === 0) return;

  const byFoodId = new Map<string, (typeof linkedItems)[number]>();
  for (const inv of linkedItems) {
    if (inv.foodId && !byFoodId.has(inv.foodId)) {
      byFoodId.set(inv.foodId, inv);
    }
  }

  const servingsByFood = new Map<string, ServingForConversion[]>();
  for (const s of foodServings) {
    const arr = servingsByFood.get(s.foodId) ?? [];
    arr.push({ label: s.label, amountInBasis: s.amountInBasis });
    servingsByFood.set(s.foodId, arr);
  }

  const logDateObj = parseDateStringToUtcDate(logDateStr);

  for (const mi of mealItems) {
    const inv = byFoodId.get(mi.foodId);
    if (!inv) continue;

    const convertedAmount = convertMealAmountToInventoryUnit(
      mi.amountInBasis,
      mi.basisUnit,
      inv.unit,
      servingsByFood.get(mi.foodId) ?? []
    );
    if (convertedAmount === null || convertedAmount <= 0) continue;

    // Deduplicate by mealItemId
    const existing = await txAny.inventoryLedgerEntry.findFirst({
      where: { userId, mealItemId: mi.id },
      select: { id: true },
    });
    if (existing) continue;

    await txAny.inventoryLedgerEntry.create({
      data: {
        userId,
        inventoryItemId: inv.id,
        entryType: "CONSUMPTION",
        quantityDelta: -Math.abs(convertedAmount),
        unit: inv.unit,
        logDate: logDateObj,
        mealItemId: mi.id,
        source: "SYSTEM",
        clientRequestId: `meal-item:${mi.id}`,
        notes: "Auto-deducted from meal log",
      },
    });
  }
}

export async function reverseInventoryForMealItems(
  tx: Prisma.TransactionClient,
  userId: string,
  mealItemIds: ReadonlyArray<string>,
  logDateStr: string
): Promise<void> {
  const txAny = tx as unknown as {
    inventoryLedgerEntry?: Prisma.TransactionClient["inventoryLedgerEntry"];
  };
  if (!txAny.inventoryLedgerEntry || mealItemIds.length === 0) {
    return;
  }

  const linked = await txAny.inventoryLedgerEntry.findMany({
    where: {
      userId,
      mealItemId: { in: [...mealItemIds] },
      entryType: "CONSUMPTION",
    },
  });

  const logDateObj = parseDateStringToUtcDate(logDateStr);

  for (const entry of linked) {
    const reverseClientId = `meal-reverse:${entry.id}`;
    const alreadyReversed = await txAny.inventoryLedgerEntry.findUnique({
      where: { userId_clientRequestId: { userId, clientRequestId: reverseClientId } },
      select: { id: true },
    });
    if (alreadyReversed) continue;

    await txAny.inventoryLedgerEntry.create({
      data: {
        userId,
        inventoryItemId: entry.inventoryItemId,
        entryType: "ADJUSTMENT",
        quantityDelta: Math.abs(entry.quantityDelta),
        unit: entry.unit,
        logDate: logDateObj,
        mealItemId: null, // Release unique slot
        source: "SYSTEM",
        clientRequestId: reverseClientId,
        notes: "Compensating adjustment for edited/deleted meal",
      },
    });
  }
}
