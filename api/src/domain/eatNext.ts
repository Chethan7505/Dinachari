import type { FoodCategory, FoodDietType, FoodPrepType, MealType } from "@prisma/client";
import { inferFoodPrepType } from "./messMenu.js";

export interface EatNextUserContext {
  dietType: string | null;
  allergies: ReadonlyArray<string>;
  foodsAvoided: ReadonlyArray<string>;
  livesInHostelOrPg: boolean | null;
  hasFridge: boolean | null;
  hasKettleOrCooking: boolean | null;
  specialisedNeedsFlag: boolean;
  monthlyFoodBudgetInr: number | null;
  monthSpentInr: number;
}

export interface EatNextGaps {
  proteinRemainingG: number;
  kcalRemaining: number;
  fibreRemainingG: number;
}

export interface EatNextFoodCandidate {
  id: string;
  name: string;
  category: FoodCategory | string;
  dietType: FoodDietType | string;
  basis: "G" | "ML";
  requiresCooking: boolean;
  prepType: FoodPrepType | null;
  kcalPer100: number | null;
  proteinPer100: number | null;
  fibrePer100: number | null;
  defaultServingLabel: string | null;
  defaultServingBasisAmount: number | null;
  isFavorite: boolean;
}

export interface EatNextPantryCandidate {
  inventoryItemId: string;
  foodId: string | null;
  name: string;
  currentStock: number;
  unit: string;
  daysUntilExpiry: number | null;
  expiringSoon: boolean;
}

export interface EatNextMessSlotCandidate {
  slotId: string;
  mealType: MealType;
  alreadyLogged: boolean;
  items: Array<{
    foodId: string;
    foodName: string;
    quantity: number;
    unitLabel: string;
    approxKcal: number | null;
    approxProteinG: number | null;
    approxFibreG: number | null;
  }>;
}

export interface EatNextSuggestion {
  id: string;
  kind: "MESS_MENU" | "PANTRY_ITEM" | "QUICK_FOOD";
  title: string;
  subtitle: string;
  reasons: string[];
  prepType: FoodPrepType | null;
  approxProteinG: number | null;
  approxKcal: number | null;
  approxFibreG: number | null;
  isApproximate: boolean;
  messSlotId?: string;
  mealType?: MealType;
  items: Array<{
    foodId: string;
    foodName: string;
    quantity: number;
    unitLabel: string;
  }>;
}

export interface EatNextResult {
  date: string;
  gaps: EatNextGaps;
  budgetRemainingInr: number | null;
  headline: string;
  disclaimer: string;
  suggestions: EatNextSuggestion[];
}

const DAIRY_NAME_RE = /\b(milk|curd|yogurt|yoghurt|paneer|cheese|whey|buttermilk|lassi|ghee|butter|dahi)\b/i;

function respectsUserDietAndAvoids(
  food: { name: string; category: string; dietType: string },
  ctx: EatNextUserContext
): boolean {
  const diet = ctx.dietType;
  if (diet === "VEGETARIAN" && (food.dietType === "NON_VEG" || food.dietType === "EGG")) {
    return false;
  }
  if (diet === "EGGETARIAN" && food.dietType === "NON_VEG") {
    return false;
  }
  if (diet === "VEGAN") {
    if (food.dietType !== "VEG") return false;
    if (food.category === "DAIRY" || DAIRY_NAME_RE.test(food.name)) return false;
  }

  const lower = food.name.toLowerCase();
  for (const term of [...ctx.allergies, ...ctx.foodsAvoided]) {
    const clean = term.trim().toLowerCase();
    if (clean && lower.includes(clean)) return false;
  }
  return true;
}

function fitsLivingSetup(prepType: FoodPrepType, ctx: EatNextUserContext): boolean {
  if (prepType === "NO_COOK" || prepType === "READY_TO_EAT") return true;
  if (prepType === "KETTLE") {
    // Allow if user hasn't explicitly disabled kettle/cooking
    return ctx.hasKettleOrCooking !== false;
  }
  // STOVE: skip if user lives in hostel/PG without cooking access
  if (ctx.livesInHostelOrPg === true && ctx.hasKettleOrCooking === false) {
    return false;
  }
  return true;
}

function prepLabel(prep: FoodPrepType): string {
  switch (prep) {
    case "NO_COOK":
      return "No-cook";
    case "KETTLE":
      return "Kettle-friendly";
    case "READY_TO_EAT":
      return "Ready to eat";
    case "STOVE":
      return "Simple cooking";
  }
}

const RAW_OR_DRY_INGREDIENT_RE = /\b(dry|raw|uncooked|cooking oil)\b/i;

function isUnreadyIngredient(food: { name: string; category: string }): boolean {
  if (food.category === "OTHER") return true;
  if (food.category === "VEGETABLE" || food.category === "FRUIT") {
    // Raw carrots, cucumber, tomatoes are ready-to-eat snacks!
    return false;
  }
  return RAW_OR_DRY_INGREDIENT_RE.test(food.name);
}

function normalizeFoodFamilyKey(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes("soya") || lower.includes("soy chunk")) return "soya-chunks";
  if (lower.includes("egg")) return "egg";
  if (lower.includes("chicken")) return "chicken";
  if (lower.includes("paneer")) return "paneer";
  if (lower.includes("whey")) return "whey";
  if (lower.includes("curd") || lower.includes("yogurt") || lower.includes("dahi")) return "curd";
  if (lower.includes("chana") || lower.includes("chickpea")) return "chana";
  if (lower.includes("peanut")) return "peanut";
  if (lower.includes("tofu")) return "tofu";
  if (lower.includes("milk")) return "milk";
  if (lower.includes("sprout")) return "sprouts";
  return lower.replace(/\s*\([^)]*\)/g, "").trim();
}

function chooseServingMultiplier(params: {
  baseProteinG: number | null;
  baseKcal: number | null;
  proteinRemainingG: number;
  hasDefaultLabel: boolean;
  category: string;
}): number {
  const { baseProteinG, baseKcal, proteinRemainingG, hasDefaultLabel, category } = params;
  if (!hasDefaultLabel) return 1;
  if (proteinRemainingG < 20 || baseProteinG == null || baseProteinG < 5) return 1;
  // Scale discrete protein-rich items (e.g., 1 egg -> 2 eggs, 50 g paneer -> 2 × 50 g)
  // while keeping portions realistic (max 2× and <= 550 kcal per suggestion).
  if (
    (category === "PROTEIN" || category === "DAIRY" || category === "PULSE") &&
    baseProteinG <= 18 &&
    baseProteinG * 2 <= Math.max(42, proteinRemainingG + 6) &&
    (baseKcal == null || baseKcal * 2 <= 550)
  ) {
    return 2;
  }
  return 1;
}

/**
 * Pure, deterministic, zero-AI "What Should I Eat Next?" recommender.
 * Never treats unknown nutrient values as 0 (keeps null as null) and always
 * uses gentle, optional phrasing.
 */
export function buildEatNextRecommendations(params: {
  date: string;
  user: EatNextUserContext;
  gaps: EatNextGaps;
  foods: ReadonlyArray<EatNextFoodCandidate>;
  pantryItems: ReadonlyArray<EatNextPantryCandidate>;
  upcomingMessSlots: ReadonlyArray<EatNextMessSlotCandidate>;
}): EatNextResult {
  const { date, user, gaps, foods, pantryItems, upcomingMessSlots } = params;

  const budgetRemainingInr =
    user.monthlyFoodBudgetInr != null
      ? Math.max(0, Math.round(user.monthlyFoodBudgetInr - user.monthSpentInr))
      : null;

  const scored: Array<{ score: number; familyKey: string; suggestion: EatNextSuggestion }> = [];

  // 1. Upcoming unlogged PG Mess Menu slots for today
  for (const slot of upcomingMessSlots) {
    if (slot.alreadyLogged || slot.items.length === 0) continue;
    let totalP = 0;
    let totalK = 0;
    let totalF = 0;
    let hasP = false;
    let hasK = false;
    let hasF = false;
    for (const it of slot.items) {
      if (it.approxProteinG != null) {
        totalP += it.approxProteinG;
        hasP = true;
      }
      if (it.approxKcal != null) {
        totalK += it.approxKcal;
        hasK = true;
      }
      if (it.approxFibreG != null) {
        totalF += it.approxFibreG;
        hasF = true;
      }
    }

    const mealLabel = slot.mealType
      .toLowerCase()
      .replace(/_/g, " ")
      .replace(/^\w/, (c) => c.toUpperCase());

    scored.push({
      score: 120 + (hasP && gaps.proteinRemainingG > 10 ? Math.min(30, totalP) : 0),
      familyKey: `mess:${slot.slotId}`,
      suggestion: {
        id: `mess:${slot.slotId}`,
        kind: "MESS_MENU",
        title: `Today's ${mealLabel} mess menu`,
        subtitle: slot.items.map((i) => i.foodName).join(" + "),
        reasons: ["On your PG menu today", "One-tap log"],
        prepType: "READY_TO_EAT",
        approxProteinG: hasP ? Math.round(totalP) : null,
        approxKcal: hasK ? Math.round(totalK) : null,
        approxFibreG: hasF ? Math.round(totalF) : null,
        isApproximate: true,
        messSlotId: slot.slotId,
        mealType: slot.mealType,
        items: slot.items.map((i) => ({
          foodId: i.foodId,
          foodName: i.foodName,
          quantity: i.quantity,
          unitLabel: i.unitLabel,
        })),
      },
    });
  }

  // Index pantry items by linked foodId
  const pantryByFoodId = new Map<string, EatNextPantryCandidate>();
  for (const p of pantryItems) {
    if (p.currentStock > 0 && p.foodId) {
      pantryByFoodId.set(p.foodId, p);
    }
  }

  // 2. Score foods from catalog, prioritising expiring pantry stock, favorites, living setup, and remaining gaps
  for (const food of foods) {
    if (!respectsUserDietAndAvoids(food, user)) continue;
    const pantryHit = pantryByFoodId.get(food.id) ?? null;

    // Never recommend dry/raw standalone ingredients (e.g., Soya Chunks Dry, Raw Oats, Oil)
    // unless the user specifically has an expiring pantry item linked to it.
    if (isUnreadyIngredient(food) && !(pantryHit && pantryHit.expiringSoon)) {
      continue;
    }

    const prep = inferFoodPrepType(food);
    if (!fitsLivingSetup(prep, user)) continue;

    // Require at least one known macro to suggest meaningfully
    if (food.proteinPer100 == null && food.kcalPer100 == null && food.fibrePer100 == null) {
      continue;
    }

    const baseServingBasis = food.defaultServingBasisAmount ?? 100;
    const baseServingLabel = food.defaultServingLabel ?? (food.basis === "ML" ? "100 ml" : "100 g");
    const baseFactor = baseServingBasis / 100;
    const baseP = food.proteinPer100 != null ? food.proteinPer100 * baseFactor : null;
    const baseK = food.kcalPer100 != null ? food.kcalPer100 * baseFactor : null;

    const multiplier = chooseServingMultiplier({
      baseProteinG: baseP,
      baseKcal: baseK,
      proteinRemainingG: gaps.proteinRemainingG,
      hasDefaultLabel: Boolean(food.defaultServingLabel),
      category: String(food.category),
    });

    const effectiveBasis = baseServingBasis * multiplier;
    const quantity = food.defaultServingLabel ? multiplier : effectiveBasis;
    const unitLabel = food.defaultServingLabel
      ? baseServingLabel
      : food.basis === "ML"
        ? "ml"
        : "g";

    const factor = effectiveBasis / 100;
    const approxP = food.proteinPer100 != null ? Math.round(food.proteinPer100 * factor) : null;
    const approxK = food.kcalPer100 != null ? Math.round(food.kcalPer100 * factor) : null;
    const approxF = food.fibrePer100 != null ? Math.round(food.fibrePer100 * factor) : null;

    const reasons: string[] = [];
    let score = 10;

    if (pantryHit) {
      score += 40;
      if (pantryHit.expiringSoon && pantryHit.daysUntilExpiry != null) {
        score += 35;
        reasons.push(
          pantryHit.daysUntilExpiry <= 0
            ? "In your pantry · use today"
            : `In your pantry · ~${pantryHit.daysUntilExpiry}d left`
        );
      } else {
        reasons.push("Already in your pantry");
      }
    }

    if (food.isFavorite) {
      score += 18;
      reasons.push("Saved favourite");
    }

    if (gaps.proteinRemainingG >= 10 && approxP != null && approxP >= 6) {
      // Scale smoothly up to higher protein servings (e.g. chicken breast, whey, paneer, eggs)
      score += Math.min(55, approxP * 1.6);
      // Reward protein density (>= 8 g protein per 100 kcal) when bridging a meaningful protein gap
      if (approxK != null && approxK > 0) {
        const proteinPer100Kcal = (approxP / approxK) * 100;
        if (proteinPer100Kcal >= 10) {
          score += 14;
        } else if (proteinPer100Kcal >= 7) {
          score += 7;
        }
      }
      reasons.push(`High protein (~${approxP} g)`);
    } else if (gaps.fibreRemainingG >= 5 && approxF != null && approxF >= 3) {
      score += Math.min(25, approxF * 4);
      reasons.push(`Adds fibre (~${approxF} g)`);
    } else if (
      !user.specialisedNeedsFlag &&
      gaps.kcalRemaining >= 200 &&
      approxK != null &&
      approxK >= 120
    ) {
      score += Math.min(20, approxK / 18);
      reasons.push(`Easy energy (~${approxK} kcal)`);
    }

    if (prep === "NO_COOK" || prep === "KETTLE") {
      score += 8;
      if (reasons.length < 2) reasons.push(prepLabel(prep));
    }

    // If fridge is unavailable, slightly penalise perishable dairy/paneer unless already in pantry
    if (user.hasFridge === false && !pantryHit && food.category === "DAIRY") {
      score -= 18;
    }

    if (reasons.length === 0) {
      reasons.push(prepLabel(prep));
    }

    const subtitle = food.defaultServingLabel
      ? `${multiplier} × ${food.defaultServingLabel}`
      : `${effectiveBasis} ${food.basis.toLowerCase()}`;

    scored.push({
      score,
      familyKey: normalizeFoodFamilyKey(food.name),
      suggestion: {
        id: `${pantryHit ? "pantry" : "food"}:${food.id}`,
        kind: pantryHit ? "PANTRY_ITEM" : "QUICK_FOOD",
        title: food.name,
        subtitle,
        reasons: reasons.slice(0, 2),
        prepType: prep,
        approxProteinG: approxP,
        approxKcal: approxK,
        approxFibreG: approxF,
        isApproximate: true,
        items: [
          {
            foodId: food.id,
            foodName: food.name,
            quantity,
            unitLabel,
          },
        ],
      },
    });
  }

  // Deduplicate by food family & title and take top 4 genuinely diverse suggestions
  scored.sort((a, b) => b.score - a.score);
  const chosen: EatNextSuggestion[] = [];
  const seenTitles = new Set<string>();
  const seenFamilies = new Set<string>();
  for (const entry of scored) {
    if (chosen.length >= 4) break;
    const titleKey = entry.suggestion.title.toLowerCase();
    if (seenTitles.has(titleKey)) continue;
    if (entry.suggestion.kind !== "MESS_MENU" && seenFamilies.has(entry.familyKey)) {
      continue;
    }
    seenTitles.add(titleKey);
    seenFamilies.add(entry.familyKey);
    chosen.push(entry.suggestion);
  }

  let headline = "Gentle ideas from your kitchen & food library";
  if (user.specialisedNeedsFlag) {
    headline = "Practical options that fit your preferences & pantry";
  } else if (gaps.proteinRemainingG >= 15) {
    headline = `~${Math.round(gaps.proteinRemainingG)} g protein remaining — easy ways to bridge it`;
  } else if (gaps.fibreRemainingG >= 6) {
    headline = `~${Math.round(gaps.fibreRemainingG)} g fibre remaining — simple plant additions`;
  } else if (gaps.kcalRemaining >= 250) {
    headline = `~${Math.round(gaps.kcalRemaining)} kcal remaining — light ways to top up`;
  } else {
    headline = "You're close to today's estimates — eat to comfort";
  }

  return {
    date,
    gaps: {
      proteinRemainingG: Math.round(Math.max(0, gaps.proteinRemainingG)),
      kcalRemaining: Math.round(Math.max(0, gaps.kcalRemaining)),
      fibreRemainingG: Math.round(Math.max(0, gaps.fibreRemainingG)),
    },
    budgetRemainingInr,
    headline,
    disclaimer: user.specialisedNeedsFlag
      ? "Rule-based ideas from your food library and pantry — always follow your healthcare professional's guidance first."
      : "Rule-based ideas using your food library, pantry stock, and today's estimates — choose whatever sounds good.",
    suggestions: chosen,
  };
}
