/**
 * Append-only Meal-to-Inventory deduction & reversal helpers.
 * - Only deducts when an active InventoryItem is linked to the MealItem's foodId,
 *   has `autoDeductOnMeal = true`, and has a compatible unit (`g` for G, `ml` for ML).
 * - Deduplicated per `mealItemId` so a meal item can never deduct stock twice.
 * - Reversals append a compensating `ADJUSTMENT` entry so the ledger stays append-only.
 */

import type { Prisma } from "@prisma/client";
import { parseDateStringToUtcDate } from "../domain/habits.js";

function isCompatibleUnit(itemUnit: string, foodBasis: string): boolean {
  const u = itemUnit.trim().toUpperCase();
  const b = foodBasis.trim().toUpperCase();
  return (u === "G" && b === "G") || (u === "ML" && b === "ML");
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
  };
  if (!txAny.inventoryItem || !txAny.inventoryLedgerEntry || mealItems.length === 0) {
    return;
  }

  const foodIds = [...new Set(mealItems.map((m) => m.foodId))];
  const linkedItems = await txAny.inventoryItem.findMany({
    where: {
      userId,
      foodId: { in: foodIds },
      autoDeductOnMeal: true,
      isActive: true,
      deletedAt: null,
    },
  });

  if (linkedItems.length === 0) return;

  const byFoodId = new Map<string, (typeof linkedItems)[number]>();
  for (const inv of linkedItems) {
    if (inv.foodId && !byFoodId.has(inv.foodId)) {
      byFoodId.set(inv.foodId, inv);
    }
  }

  const logDateObj = parseDateStringToUtcDate(logDateStr);

  for (const mi of mealItems) {
    const inv = byFoodId.get(mi.foodId);
    if (!inv || !isCompatibleUnit(inv.unit, mi.basisUnit)) continue;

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
        quantityDelta: -Math.abs(mi.amountInBasis),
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
