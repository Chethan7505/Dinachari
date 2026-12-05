/**
 * Domain logic for meal tracking: habit-credit rules, nutrient snapshots,
 * protein-gap suggestions, and rating label dictionaries.
 *
 * All functions are pure and independently testable.
 */

import type { FoodCategory } from "@prisma/client";
import { computeNutrients, sumNutrients, type ComputableFood } from "./foods.js";

// ─── Types ──────────────────────────────────────────────────────────────────

export type MealTypeKey =
  | "BREAKFAST"
  | "LUNCH"
  | "DINNER"
  | "MORNING_SNACK"
  | "EVENING_SNACK"
  | "OTHER";

export interface HabitCreditRule {
  /** Habit definition key (matches HabitDefinition.key). */
  habitKey: string;
  /** Food categories that can earn credit for this habit. */
  categories: ReadonlyArray<FoodCategory>;
  /** Minimum basis amount (grams or ml) needed in one meal to earn 1 credit. */
  minAmountInBasis?: number;
  /** Maximum credits this habit can earn per meal (default 1). */
  maxCreditsPerMeal?: number;
}

/**
 * Conservative habit-credit rules.
 * Prepared dishes (PREPARED_DISH) NEVER auto-credit vegetable, protein,
 * pulse, or fruit habits — the category must match exactly.
 */
export const HABIT_CREDIT_RULES: readonly HabitCreditRule[] = [
  {
    habitKey: "protein",
    categories: ["PROTEIN"],
    minAmountInBasis: 50,
    maxCreditsPerMeal: 1,
  },
  {
    habitKey: "dairy",
    categories: ["DAIRY"],
    minAmountInBasis: 100,
    maxCreditsPerMeal: 1,
  },
  {
    habitKey: "fruits",
    categories: ["FRUIT"],
    minAmountInBasis: 80,
    maxCreditsPerMeal: 2, // 2 servings needed daily
  },
  {
    habitKey: "vegetables",
    categories: ["VEGETABLE"],
    minAmountInBasis: 50,
    maxCreditsPerMeal: 1,
  },
  {
    habitKey: "pulses",
    categories: ["PULSE"],
    minAmountInBasis: 50,
    maxCreditsPerMeal: 1,
  },
  {
    habitKey: "healthy_fats",
    categories: ["NUTS_SEEDS"],
    minAmountInBasis: 20,
    maxCreditsPerMeal: 1,
  },
  // Weekly habits credited through food category too
  {
    habitKey: "leafy_greens",
    categories: ["VEGETABLE"],
    minAmountInBasis: 40,
    maxCreditsPerMeal: 1,
  },
  {
    habitKey: "soya_chunks",
    categories: ["PROTEIN", "PULSE"],
    minAmountInBasis: 30,
    maxCreditsPerMeal: 1,
  },
  {
    habitKey: "chicken_or_fish",
    categories: ["PROTEIN"],
    minAmountInBasis: 50,
    maxCreditsPerMeal: 1,
  },
];

export interface MealItemInput {
  foodId: string;
  category: FoodCategory;
  amountInBasis: number;
  /** Sub-category hint for weekly habits — e.g. food name contains "soya" or "chicken". */
  nameHint?: string;
}

export interface HabitCreditSuggestion {
  habitKey: string;
  label: string;
  /** True if this meal's items meet the rule's threshold. */
  suggested: boolean;
  /** True if the user already has a log for this habit today (before this meal). */
  alreadyDone: boolean;
}

/**
 * Suggests habit credits based on what foods were logged in a meal.
 * Never auto-credits; the caller must present these to the user for confirmation.
 *
 * @param mealItems - Each item with its food category and amount in basis (g or ml).
 * @param existingHabitLogsToday - Current quantity logged per habit key for today.
 * @param habitDefs - Active habit definitions for the user (key → label map).
 */
export function suggestHabitCredits(
  mealItems: ReadonlyArray<MealItemInput>,
  existingHabitLogsToday: Readonly<Record<string, number>>,
  habitDefs: ReadonlyArray<{ key: string; label: string }>
): HabitCreditSuggestion[] {
  const habitLabelMap = new Map(habitDefs.map((h) => [h.key, h.label]));

  const suggestions: HabitCreditSuggestion[] = [];

  for (const rule of HABIT_CREDIT_RULES) {
    // Skip habit if not in user's active definitions
    if (!habitLabelMap.has(rule.habitKey)) continue;

    // For weekly habits (leafy_greens, soya_chunks, chicken_or_fish):
    // apply extra name-based filtering to avoid false credits.
    const qualifyingItems = mealItems.filter((item) => {
      if (!rule.categories.includes(item.category)) return false;

      // Extra specificity for leafy_greens: only credit leafy vegetables (not potato/onion/carrot)
      if (rule.habitKey === "leafy_greens") {
        const hint = (item.nameHint ?? "").toLowerCase();
        return (
          hint.includes("palak") ||
          hint.includes("spinach") ||
          hint.includes("methi") ||
          hint.includes("fenugreek") ||
          hint.includes("soppu") ||
          hint.includes("keerai") ||
          hint.includes("greens") ||
          hint.includes("leafy") ||
          hint.includes("amaranth") ||
          hint.includes("moringa") ||
          hint.includes("drumstick leaves") ||
          hint.includes("saag") ||
          hint.includes("sarson") ||
          hint.includes("kale") ||
          hint.includes("lettuce") ||
          hint.includes("coriander") ||
          hint.includes("cabbage")
        );
      }

      // Extra specificity for soya_chunks: only credit if name contains "soya" / "soy"
      if (rule.habitKey === "soya_chunks") {
        return (item.nameHint ?? "").toLowerCase().includes("soy");
      }

      // Extra specificity for chicken_or_fish: only credit if name contains "chicken" / "fish" / "tuna" / "prawn"
      if (rule.habitKey === "chicken_or_fish") {
        const hint = (item.nameHint ?? "").toLowerCase();
        return (
          hint.includes("chicken") ||
          hint.includes("fish") ||
          hint.includes("tuna") ||
          hint.includes("prawn") ||
          hint.includes("salmon") ||
          hint.includes("mackerel")
        );
      }

      return true;
    });

    if (qualifyingItems.length === 0) continue;

    const minAmt = rule.minAmountInBasis ?? 0;
    const totalBasisInCategory = qualifyingItems.reduce(
      (acc, item) => acc + item.amountInBasis,
      0
    );

    const suggested = totalBasisInCategory >= minAmt;

    // Check if already done today
    const currentQty = existingHabitLogsToday[rule.habitKey] ?? 0;
    const required = rule.habitKey === "fruits" ? 2 : 1;
    const alreadyDone = currentQty >= required;

    // Only surface the suggestion if relevant
    if (suggested || alreadyDone) {
      suggestions.push({
        habitKey: rule.habitKey,
        label: habitLabelMap.get(rule.habitKey) ?? rule.habitKey,
        suggested,
        alreadyDone,
      });
    }
  }

  return suggestions;
}

// ─── Nutrient snapshot ───────────────────────────────────────────────────────

export interface MealItemSnapshotResult {
  basisAmount: number;
  basisUnit: "G" | "ML";
  /** Stored in JSONB on MealItem. null means unknown. */
  nutrients: Record<string, number | null>;
  unknownKeys: string[];
}

/**
 * Computes a point-in-time nutrient snapshot for one meal item.
 * Wraps computeNutrients so the snapshot is immutable after logging.
 */
export function computeMealItemSnapshot(
  food: ComputableFood,
  quantity: number,
  unit: string,
  allNutrientKeys?: ReadonlyArray<string>
): MealItemSnapshotResult {
  const result = computeNutrients(food, quantity, unit, allNutrientKeys);
  return {
    basisAmount: result.basisAmount,
    basisUnit: result.basisUnit,
    nutrients: result.nutrients,
    unknownKeys: result.missingNutrients,
  };
}

// ─── Day totals ──────────────────────────────────────────────────────────────

export interface DayNutritionSummary {
  totals: Record<string, number | null>;
  missingCounts: Record<string, number>;
  mealCount: number;
  itemCount: number;
  /** Approx. notation must be shown when any missingCounts value > 0. */
  hasApproximations: boolean;
}

/**
 * Sums nutrients across all meal items for a day.
 */
export function computeDayNutritionSummary(
  mealItemNutrients: ReadonlyArray<Record<string, number | null>>
): DayNutritionSummary {
  const result = sumNutrients(mealItemNutrients);
  const hasApproximations = Object.values(result.missingCounts).some((c) => c > 0);
  return {
    totals: result.totals,
    missingCounts: result.missingCounts,
    mealCount: 0, // Caller sets this
    itemCount: result.itemCount,
    hasApproximations,
  };
}

// ─── Protein gap ─────────────────────────────────────────────────────────────

export interface ProteinGapOption {
  foodName: string;
  category: FoodCategory;
  quantityG: number;
  quantityLabel: string;
  proteinG: number;
}

export interface ProteinGapDietPrefs {
  dietType?: string | null;
  foodsAvoided?: ReadonlyArray<string> | null;
}

const MEAT_FISH_PATTERN =
  /\b(chicken|mutton|lamb|beef|pork|fish|tuna|salmon|prawn|shrimp|crab|meat|keema|sausage|bacon|turkey|duck|rohu|mackerel|sardine|pomfret)\b/i;
const EGG_PATTERN = /\b(egg|eggs|omelette|omelet|bhurji)\b/i;
const DAIRY_PATTERN =
  /\b(milk|curd|yogurt|yoghurt|paneer|cheese|whey|buttermilk|lassi|ghee|butter|dahi|chhena|khoa)\b/i;

function isFoodAllowedForDiet(
  food: { name: string; category: FoodCategory },
  prefs?: ProteinGapDietPrefs
): boolean {
  if (!prefs) return true;
  const name = food.name;
  const diet = prefs.dietType ?? null;
  if (diet === "VEGETARIAN" || diet === "EGGETARIAN" || diet === "VEGAN") {
    if (MEAT_FISH_PATTERN.test(name)) return false;
  }
  if (diet === "VEGETARIAN" || diet === "VEGAN") {
    if (EGG_PATTERN.test(name)) return false;
  }
  if (diet === "VEGAN") {
    if (food.category === "DAIRY" || DAIRY_PATTERN.test(name)) return false;
  }
  if (prefs.foodsAvoided && prefs.foodsAvoided.length > 0) {
    const lowerName = name.toLowerCase();
    for (const avoided of prefs.foodsAvoided) {
      const token = avoided.trim().toLowerCase();
      if (token && lowerName.includes(token)) return false;
    }
  }
  return true;
}

/**
 * Returns up to 3 food options that could close the protein gap.
 * Rule-based only — no AI. Respects user dietType and foodsAvoided when provided.
 *
 * @param currentProteinG - Protein already logged today (g).
 * @param targetProteinG  - User's daily protein target (g).
 * @param candidateFoods  - Foods from PROTEIN/PULSE/DAIRY category to suggest from.
 * @param dietPrefs       - Optional user dietType and foodsAvoided preferences.
 */
export function computeProteinGap(
  currentProteinG: number,
  targetProteinG: number,
  candidateFoods: ReadonlyArray<{
    name: string;
    category: FoodCategory;
    proteinPer100g: number | null;
  }>,
  dietPrefs?: ProteinGapDietPrefs
): { gapG: number; options: ProteinGapOption[] } {
  const gapG = Math.max(0, targetProteinG - currentProteinG);
  if (gapG < 2) return { gapG: 0, options: [] };

  const options: ProteinGapOption[] = [];

  const DRY_OR_RAW_PATTERN = /\b(dry|raw|uncooked)\b/i;

  for (const food of candidateFoods) {
    if (options.length >= 3) break;
    if (DRY_OR_RAW_PATTERN.test(food.name)) continue;
    if (!isFoodAllowedForDiet(food, dietPrefs)) continue;
    if (!food.proteinPer100g || food.proteinPer100g <= 0) continue;

    const neededG = Math.ceil((gapG / food.proteinPer100g) * 100);
    if (neededG > 500) continue; // Unreasonably large portion — skip

    options.push({
      foodName: food.name,
      category: food.category,
      quantityG: neededG,
      quantityLabel: `${neededG} g`,
      proteinG: Math.round((neededG * food.proteinPer100g) / 100),
    });
  }

  return { gapG: Math.round(gapG), options };
}

// ─── Rating labels ───────────────────────────────────────────────────────────

/** Satisfaction rating labels — never merged with fullness. */
export const SATISFACTION_LABELS: Readonly<Record<number, string>> = {
  1: "Very unsatisfied",
  2: "Somewhat unsatisfied",
  3: "Neutral",
  4: "Satisfied",
  5: "Very satisfied",
};

/** Fullness rating labels — never merged with satisfaction. */
export const FULLNESS_LABELS: Readonly<Record<number, string>> = {
  1: "Still hungry",
  2: "Slightly hungry",
  3: "Comfortably satisfied",
  4: "Very full",
  5: "Uncomfortably full",
};

/** Appetite rating labels — optional field, displayed separately. */
export const APPETITE_LABELS: Readonly<Record<number, string>> = {
  1: "No appetite",
  2: "Low appetite",
  3: "Moderate appetite",
  4: "Good appetite",
  5: "Very hungry",
};

// ─── Meal type suggestion ─────────────────────────────────────────────────────

/**
 * Suggests the most appropriate meal type based on the hour of day (0-23).
 */
export function suggestedMealType(hour: number): MealTypeKey {
  if (hour < 10) return "BREAKFAST";
  if (hour < 12) return "MORNING_SNACK";
  if (hour < 16) return "LUNCH";
  if (hour < 19) return "EVENING_SNACK";
  return "DINNER";
}
