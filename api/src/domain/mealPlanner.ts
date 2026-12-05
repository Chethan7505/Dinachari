import type { FoodCategory } from "@prisma/client";

export interface PlannedIngredientNeed {
  foodId: string | null;
  name: string;
  category: FoodCategory;
  neededBasisAmount: number;
  basisUnit: "g" | "ml";
}

export interface PantryStockSnapshot {
  inventoryItemId: string;
  foodId: string | null;
  name: string;
  unit: string;
  currentStock: number;
  unitToBasisFactor: number | null;
}

export interface RecentExpenseSample {
  itemName: string;
  amountInr: number;
  logDate: string;
}

export interface GeneratedGroceryItem {
  foodId: string | null;
  inventoryItemId: string | null;
  name: string;
  category: FoodCategory;
  neededQuantity: number;
  inStockQuantity: number;
  toBuyQuantity: number;
  unit: "g" | "ml";
  estimatedCostInr: number | null;
}

function normalizeName(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function convertStockToBasis(
  stock: number,
  unit: string,
  basisUnit: "g" | "ml",
  customFactor: number | null
): number {
  if (stock <= 0) return 0;
  const u = unit.trim().toLowerCase();
  if (customFactor && customFactor > 0) {
    return stock * customFactor;
  }
  if (basisUnit === "g") {
    if (u === "g" || u === "gm" || u === "gram" || u === "grams") return stock;
    if (u === "kg" || u === "kilogram" || u === "kilograms") return stock * 1000;
  }
  if (basisUnit === "ml") {
    if (u === "ml") return stock;
    if (u === "l" || u === "ltr" || u === "litre" || u === "liter" || u === "litres") {
      return stock * 1000;
    }
  }
  return 0;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Pure P07 grocery generator:
 * 1. Aggregates total planned ingredient needs across a week (foods + recipe ingredients).
 * 2. Subtracts matching pantry stock (matched by foodId or normalized name, converting kg/L to g/ml).
 * 3. Estimates item cost in ₹ from recent expense history if available.
 */
export function computeAutoGroceryList(input: {
  needs: PlannedIngredientNeed[];
  pantry: PantryStockSnapshot[];
  recentExpenses: RecentExpenseSample[];
}): {
  items: GeneratedGroceryItem[];
  totalEstimatedCostInr: number;
} {
  // Aggregate needs by foodId (or normalized name + basisUnit)
  const grouped = new Map<
    string,
    {
      foodId: string | null;
      name: string;
      category: FoodCategory;
      neededBasisAmount: number;
      basisUnit: "g" | "ml";
    }
  >();

  for (const need of input.needs) {
    if (need.neededBasisAmount <= 0) continue;
    const key = need.foodId
      ? `food:${need.foodId}:${need.basisUnit}`
      : `name:${normalizeName(need.name)}:${need.basisUnit}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.neededBasisAmount += need.neededBasisAmount;
    } else {
      grouped.set(key, { ...need });
    }
  }

  // Index most recent expense price by normalized item name
  const priceByName = new Map<string, number>();
  const sortedExpenses = [...input.recentExpenses].sort((a, b) =>
    b.logDate.localeCompare(a.logDate)
  );
  for (const exp of sortedExpenses) {
    const key = normalizeName(exp.itemName);
    if (!priceByName.has(key) && exp.amountInr > 0) {
      priceByName.set(key, exp.amountInr);
    }
  }

  const items: GeneratedGroceryItem[] = [];
  let totalEstimatedCostInr = 0;

  for (const need of grouped.values()) {
    const normNeed = normalizeName(need.name);
    const matchingPantry = input.pantry.find(
      (p) =>
        (need.foodId && p.foodId === need.foodId) ||
        normalizeName(p.name) === normNeed ||
        normNeed.includes(normalizeName(p.name)) ||
        normalizeName(p.name).includes(normNeed)
    );

    const inStock = matchingPantry
      ? convertStockToBasis(
          matchingPantry.currentStock,
          matchingPantry.unit,
          need.basisUnit,
          matchingPantry.unitToBasisFactor
        )
      : 0;

    const toBuy = Math.max(0, round1(need.neededBasisAmount - inStock));
    if (toBuy <= 0) continue;

    // Look up recent purchase price by exact or substring match
    let estimatedCostInr: number | null = priceByName.get(normNeed) ?? null;
    if (estimatedCostInr === null) {
      for (const [expName, amt] of priceByName.entries()) {
        if (expName.length >= 3 && (normNeed.includes(expName) || expName.includes(normNeed))) {
          estimatedCostInr = amt;
          break;
        }
      }
    }

    if (estimatedCostInr !== null) {
      totalEstimatedCostInr += estimatedCostInr;
    }

    items.push({
      foodId: need.foodId,
      inventoryItemId: matchingPantry?.inventoryItemId ?? null,
      name: need.name,
      category: need.category,
      neededQuantity: round1(need.neededBasisAmount),
      inStockQuantity: round1(inStock),
      toBuyQuantity: toBuy,
      unit: need.basisUnit,
      estimatedCostInr,
    });
  }

  items.sort((a, b) => a.name.localeCompare(b.name));
  return {
    items,
    totalEstimatedCostInr: Math.round(totalEstimatedCostInr),
  };
}

export function getMondayOfWeekIso(dateIso: string): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMon = dow === 0 ? -6 : 1 - dow;
  dt.setUTCDate(dt.getUTCDate() + offsetToMon);
  return dt.toISOString().slice(0, 10);
}

export function addDaysIso(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  return dt.toISOString().slice(0, 10);
}
