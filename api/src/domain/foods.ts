export type FoodBasis = "G" | "ML";

export interface FoodServingInput {
  id?: string;
  label: string;
  amountInBasis: number;
  isDefault?: boolean;
}

export interface FoodNutrientInput {
  nutrientKey: string;
  amountPer100: number;
}

export interface ComputableFood {
  basis: FoodBasis;
  servings: ReadonlyArray<FoodServingInput>;
  nutrients: ReadonlyArray<FoodNutrientInput>;
}

export interface ComputedNutrientsResult {
  basisAmount: number;
  basisUnit: FoodBasis;
  /** Value per nutrient key; `null` means unknown (never treated as 0). */
  nutrients: Record<string, number | null>;
  missingNutrients: string[];
}

/**
 * Resolves `quantity` + `unit` ("g", "ml", or a serving label/id) into grams or ml
 * and computes each nutrient's amount. Missing nutrient rows remain `null` (unknown).
 */
export function computeNutrients(
  food: ComputableFood,
  quantity: number,
  unit: string,
  allNutrientKeys?: ReadonlyArray<string>
): ComputedNutrientsResult {
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new Error("quantity must be a positive number");
  }

  const trimmedUnit = unit.trim();
  const upperUnit = trimmedUnit.toUpperCase();
  let basisAmount: number;

  if (upperUnit === "G" && food.basis === "G") {
    basisAmount = quantity;
  } else if (upperUnit === "ML" && food.basis === "ML") {
    basisAmount = quantity;
  } else {
    const serving = food.servings.find(
      (s) =>
        s.id === trimmedUnit ||
        s.label.toLowerCase() === trimmedUnit.toLowerCase()
    );
    if (!serving) {
      throw new Error(`Unknown unit "${unit}" for food with basis ${food.basis}`);
    }
    basisAmount = quantity * serving.amountInBasis;
  }

  const factor = basisAmount / 100;
  const knownMap = new Map<string, number>();
  for (const n of food.nutrients) {
    knownMap.set(n.nutrientKey, Number((n.amountPer100 * factor).toFixed(2)));
  }

  const keys = allNutrientKeys ?? food.nutrients.map((n) => n.nutrientKey);
  const nutrients: Record<string, number | null> = {};
  const missingNutrients: string[] = [];

  for (const key of keys) {
    const val = knownMap.get(key);
    if (val === undefined) {
      nutrients[key] = null;
      missingNutrients.push(key);
    } else {
      nutrients[key] = val;
    }
  }

  return {
    basisAmount: Number(basisAmount.toFixed(2)),
    basisUnit: food.basis,
    nutrients,
    missingNutrients,
  };
}

export interface SumNutrientsResult {
  totals: Record<string, number | null>;
  missingCounts: Record<string, number>;
  itemCount: number;
}

/**
 * Sums nutrients across multiple computed food items.
 * Tracks how many items had an unknown (`null`) value per nutrient so callers
 * can display "approx." and "N items missing data".
 */
export function sumNutrients(
  items: ReadonlyArray<Record<string, number | null>>
): SumNutrientsResult {
  const keys = new Set<string>();
  for (const item of items) {
    for (const k of Object.keys(item)) {
      keys.add(k);
    }
  }

  const totals: Record<string, number | null> = {};
  const missingCounts: Record<string, number> = {};

  for (const key of keys) {
    let sum = 0;
    let knownCount = 0;
    let missingCount = 0;

    for (const item of items) {
      const val = item[key];
      if (val === null || val === undefined) {
        missingCount += 1;
      } else {
        sum += val;
        knownCount += 1;
      }
    }

    totals[key] = knownCount > 0 ? Number(sum.toFixed(2)) : null;
    missingCounts[key] = missingCount;
  }

  return {
    totals,
    missingCounts,
    itemCount: items.length,
  };
}

export interface SearchableFood {
  name: string;
  aliases: ReadonlyArray<string>;
}

/**
 * Returns rank score (0 = exact, 1 = prefix, 2 = contains, null = no match)
 * across food name and aliases (case-insensitive).
 */
export function matchFoodRank(food: SearchableFood, rawQuery: string): number | null {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 0;

  const candidates = [food.name, ...food.aliases].map((s) => s.toLowerCase());
  let best: number | null = null;

  for (const text of candidates) {
    let rank: number | null = null;
    if (text === q) rank = 0;
    else if (text.startsWith(q)) rank = 1;
    else if (text.includes(q)) rank = 2;

    if (rank !== null && (best === null || rank < best)) {
      best = rank;
    }
  }

  return best;
}

export function rankFoodSearch<T extends SearchableFood>(
  foods: ReadonlyArray<T>,
  rawQuery: string
): T[] {
  const q = rawQuery.trim();
  if (!q) {
    return [...foods].sort((a, b) => a.name.localeCompare(b.name));
  }

  const matched: Array<{ item: T; rank: number }> = [];
  for (const item of foods) {
    const rank = matchFoodRank(item, q);
    if (rank !== null) {
      matched.push({ item, rank });
    }
  }

  matched.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.item.name.localeCompare(b.item.name);
  });

  return matched.map((m) => m.item);
}
