import { computeNutrients, type FoodBasis } from "./foods.js";

export const RECIPE_NUTRIENT_KEYS = [
  "kcal",
  "protein",
  "carbs",
  "fat",
  "fibre",
  "calcium",
  "iron",
  "magnesium",
  "zinc",
  "potassium",
  "vit_a",
  "vit_c",
  "vit_d",
  "vit_b12",
  "folate",
  "vit_b1",
  "vit_b2",
  "vit_b6",
] as const;

export type DietTypeValue = "VEG" | "EGG" | "NON_VEG";

export interface RecipeIngredientCalcInput {
  foodName: string;
  dietType: DietTypeValue;
  basis: FoodBasis;
  servings: Array<{ label: string; amountInBasis: number }>;
  nutrients: Array<{ nutrientKey: string; amountPer100: number }>;
  quantity: number;
  unitLabel: string;
}

export interface ComputedRecipeNutrition {
  totalBasisAmount: number;
  effectiveTotalGrams: number;
  servingGrams: number;
  dietType: DietTypeValue;
  totalNutrients: Record<string, number | null>;
  perServingNutrients: Record<string, number | null>;
  per100gNutrients: Record<string, number | null>;
  unknownKeys: string[];
}

function roundNutrient(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Computes conservative diet classification across recipe ingredients:
 * NON_VEG overrides EGG, which overrides VEG.
 */
export function inferRecipeDietType(dietTypes: ReadonlyArray<DietTypeValue>): DietTypeValue {
  if (dietTypes.includes("NON_VEG")) return "NON_VEG";
  if (dietTypes.includes("EGG")) return "EGG";
  return "VEG";
}

/**
 * Pure recipe nutrition aggregation.
 * Strictly honors unknown-never-zero semantics: if ANY ingredient lacks a nutrient,
 * that nutrient is marked in `unknownKeys` (macros that are partial still sum known
 * amounts for transparency when at least one ingredient has data, while keys where
 * no ingredient has data remain `null`).
 */
export function computeRecipeNutrition(
  ingredients: ReadonlyArray<RecipeIngredientCalcInput>,
  servingsCount: number,
  totalCookedGrams?: number | null,
  keys: ReadonlyArray<string> = RECIPE_NUTRIENT_KEYS
): ComputedRecipeNutrition {
  const safeServings = Number.isFinite(servingsCount) && servingsCount > 0 ? servingsCount : 1;
  let totalBasisAmount = 0;

  const knownSums: Record<string, number> = {};
  const hasAnyKnown: Record<string, boolean> = {};
  const missingInSome = new Set<string>();

  for (const key of keys) {
    knownSums[key] = 0;
    hasAnyKnown[key] = false;
  }

  for (const ing of ingredients) {
    const computed = computeNutrients(
      {
        basis: ing.basis,
        servings: ing.servings,
        nutrients: ing.nutrients,
      },
      ing.quantity,
      ing.unitLabel,
      keys
    );
    totalBasisAmount += computed.basisAmount;

    for (const key of keys) {
      const val = computed.nutrients[key];
      if (val === null || val === undefined) {
        missingInSome.add(key);
      } else {
        knownSums[key] = (knownSums[key] ?? 0) + val;
        hasAnyKnown[key] = true;
      }
    }
  }

  const effectiveTotalGrams =
    totalCookedGrams && totalCookedGrams > 0
      ? totalCookedGrams
      : totalBasisAmount > 0
        ? totalBasisAmount
        : 100 * safeServings;
  const servingGrams = Math.max(1, roundNutrient(effectiveTotalGrams / safeServings));

  const totalNutrients: Record<string, number | null> = {};
  const perServingNutrients: Record<string, number | null> = {};
  const per100gNutrients: Record<string, number | null> = {};
  const unknownKeys: string[] = [];

  for (const key of keys) {
    const isUnknownInSome = missingInSome.has(key);
    if (isUnknownInSome) {
      unknownKeys.push(key);
    }

    if (!hasAnyKnown[key]) {
      totalNutrients[key] = null;
      perServingNutrients[key] = null;
      per100gNutrients[key] = null;
    } else {
      const total = roundNutrient(knownSums[key] ?? 0);
      totalNutrients[key] = total;
      perServingNutrients[key] = roundNutrient(total / safeServings);
      per100gNutrients[key] =
        effectiveTotalGrams > 0 ? roundNutrient((total / effectiveTotalGrams) * 100) : null;
    }
  }

  return {
    totalBasisAmount: roundNutrient(totalBasisAmount),
    effectiveTotalGrams: roundNutrient(effectiveTotalGrams),
    servingGrams,
    dietType: inferRecipeDietType(ingredients.map((i) => i.dietType)),
    totalNutrients,
    perServingNutrients,
    per100gNutrients,
    unknownKeys,
  };
}
