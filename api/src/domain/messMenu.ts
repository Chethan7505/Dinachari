import type { FoodCategory, FoodDietType, FoodPrepType, MealType } from "@prisma/client";
import { parseDateStringToUtcDate } from "./habits.js";

/**
 * Classifies a food's practical preparation requirement for PG/hostel users
 * when an explicit `prepType` column has not been set.
 */
export function inferFoodPrepType(food: {
  name: string;
  category: FoodCategory | string;
  requiresCooking?: boolean | null;
  prepType?: FoodPrepType | string | null;
}): FoodPrepType {
  if (
    food.prepType === "NO_COOK" ||
    food.prepType === "KETTLE" ||
    food.prepType === "STOVE" ||
    food.prepType === "READY_TO_EAT"
  ) {
    return food.prepType;
  }

  const lower = food.name.toLowerCase();

  // Kettle-friendly staples common in Indian hostels/PGs
  if (
    lower.includes("oats") ||
    lower.includes("soya chunk") ||
    lower.includes("boiled") ||
    lower.includes("poached") ||
    lower.includes("maggi") ||
    lower.includes("tea") ||
    lower.includes("coffee") ||
    lower.includes("ragi malt") ||
    lower.includes("soup")
  ) {
    return "KETTLE";
  }

  if (
    food.category === "FRUIT" ||
    food.category === "NUTS_SEEDS" ||
    food.category === "SUPPLEMENT" ||
    food.category === "DAIRY"
  ) {
    return "NO_COOK";
  }

  if (
    lower.includes("peanut butter") ||
    lower.includes("bread") ||
    lower.includes("sprout") ||
    lower.includes("banana") ||
    lower.includes("roasted chana") ||
    lower.includes("makhana") ||
    lower.includes("salad") ||
    lower.includes("cucumber") ||
    lower.includes("carrot")
  ) {
    return "NO_COOK";
  }

  if (food.category === "PREPARED_DISH") {
    return "READY_TO_EAT";
  }

  if (food.requiresCooking) {
    return "STOVE";
  }

  return "READY_TO_EAT";
}

/**
 * Resolves the Monday-based dayOfWeek (0 = Mon .. 6 = Sun) and repeating
 * weekIndex (0 .. cycleWeeks - 1) for a target YYYY-MM-DD date relative to
 * the menu's cycleStartDate.
 */
export function resolveCycleWeekAndDay(
  targetDateStr: string,
  cycleStartDateStr: string,
  cycleWeeks: number
): { weekIndex: number; dayOfWeek: number } {
  const safeCycle = Math.max(1, Math.min(4, Math.floor(cycleWeeks || 1)));
  const target = parseDateStringToUtcDate(targetDateStr);
  const start = parseDateStringToUtcDate(cycleStartDateStr);

  // Align start to the Monday of its ISO week so week boundaries always fall on Monday
  const startJsDay = start.getUTCDay(); // 0=Sun..6=Sat
  const startMonOffset = startJsDay === 0 ? -6 : 1 - startJsDay;
  const startMondayMs = start.getTime() + startMonOffset * 86_400_000;

  const targetJsDay = target.getUTCDay();
  const dayOfWeek = targetJsDay === 0 ? 6 : targetJsDay - 1; // 0=Mon..6=Sun

  const diffDays = Math.floor((target.getTime() - startMondayMs) / 86_400_000);
  const diffWeeks = Math.floor(diffDays / 7);
  const weekIndex = ((diffWeeks % safeCycle) + safeCycle) % safeCycle;

  return { weekIndex, dayOfWeek };
}

export const DAY_OF_WEEK_LABELS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

export const MESS_MEAL_ORDER: readonly MealType[] = [
  "BREAKFAST",
  "LUNCH",
  "EVENING_SNACK",
  "DINNER",
];

export interface StarterMenuSlotPlan {
  weekIndex: number;
  dayOfWeek: number;
  mealType: MealType;
  notes: string;
  items: Array<{ foodId: string; quantity: number; unitLabel: string }>;
}

/**
 * Builds a practical South Indian / Bengaluru PG starter weekly schedule
 * using whichever matching foods exist in the user's visible food catalog,
 * strictly respecting the user's dietType.
 */
export function buildStarterPgMenuSlots(
  catalog: ReadonlyArray<{
    id: string;
    name: string;
    dietType: FoodDietType | string;
    servings: ReadonlyArray<{ label: string; isDefault: boolean }>;
  }>,
  userDietType: string | null | undefined
): StarterMenuSlotPlan[] {
  const allowEgg = userDietType !== "VEGETARIAN" && userDietType !== "VEGAN";
  const allowNonVeg = userDietType === "NON_VEGETARIAN" || userDietType === "OTHER";
  const allowDairy = userDietType !== "VEGAN";

  const isAllowed = (food: { name: string; dietType: string }) => {
    if (food.dietType === "NON_VEG" && !allowNonVeg) return false;
    if (food.dietType === "EGG" && !allowEgg) return false;
    if (!allowDairy && /\b(curd|milk|paneer|dahi|buttermilk|ghee)\b/i.test(food.name)) {
      return false;
    }
    return true;
  };

  const findFood = (...keywords: string[]) => {
    for (const kw of keywords) {
      const lower = kw.toLowerCase();
      const hit = catalog.find(
        (f) => isAllowed(f) && f.name.toLowerCase().includes(lower)
      );
      if (hit) return hit;
    }
    return null;
  };

  const defaultUnit = (food: { servings: ReadonlyArray<{ label: string; isDefault: boolean }> }) => {
    const def = food.servings.find((s) => s.isDefault) ?? food.servings[0];
    return def ? def.label : "g";
  };

  const makeItem = (
    food: ReturnType<typeof findFood>,
    quantity: number
  ): { foodId: string; quantity: number; unitLabel: string } | null => {
    if (!food) return null;
    const unitLabel = defaultUnit(food);
    return {
      foodId: food.id,
      quantity: unitLabel === "g" || unitLabel === "ml" ? quantity * 100 : quantity,
      unitLabel,
    };
  };

  const idli = findFood("idli");
  const dosa = findFood("dosa");
  const upma = findFood("upma", "poha");
  const poha = findFood("poha", "upma");
  const rice = findFood("cooked white rice", "steamed rice", "rice");
  const sambar = findFood("sambar", "dal");
  const dal = findFood("dal", "sambar");
  const curd = findFood("curd", "dahi", "buttermilk");
  const chapati = findFood("chapati", "roti", "phulka");
  const palya = findFood("palya", "sabzi", "spinach", "mixed veg");
  const egg = findFood("boiled whole egg", "boiled egg", "egg");
  const paneer = findFood("paneer");
  const soya = findFood("soya");
  const chicken = findFood("chicken");
  const banana = findFood("banana", "apple");
  const peanut = findFood("roasted peanuts", "peanut", "chana");

  const templates: Array<{
    dayOfWeek: number;
    mealType: MealType;
    notes: string;
    picks: Array<ReturnType<typeof makeItem>>;
  }> = [
    // Mon
    { dayOfWeek: 0, mealType: "BREAKFAST", notes: "PG breakfast", picks: [makeItem(idli, 3), makeItem(sambar, 1), makeItem(egg, 2)] },
    { dayOfWeek: 0, mealType: "LUNCH", notes: "PG lunch", picks: [makeItem(rice, 1), makeItem(sambar, 1), makeItem(curd, 1)] },
    { dayOfWeek: 0, mealType: "DINNER", notes: "PG dinner", picks: [makeItem(chapati, 3), makeItem(dal, 1), makeItem(palya, 1)] },
    // Tue
    { dayOfWeek: 1, mealType: "BREAKFAST", notes: "PG breakfast", picks: [makeItem(poha, 1), makeItem(banana, 1), makeItem(egg, 2)] },
    { dayOfWeek: 1, mealType: "LUNCH", notes: "PG lunch", picks: [makeItem(rice, 1), makeItem(dal, 1), makeItem(palya, 1)] },
    { dayOfWeek: 1, mealType: "DINNER", notes: "PG dinner", picks: [makeItem(chapati, 3), makeItem(soya ?? paneer ?? dal, 1)] },
    // Wed
    { dayOfWeek: 2, mealType: "BREAKFAST", notes: "PG breakfast", picks: [makeItem(dosa, 2), makeItem(sambar, 1)] },
    { dayOfWeek: 2, mealType: "LUNCH", notes: "PG lunch", picks: [makeItem(rice, 1), makeItem(sambar, 1), makeItem(curd, 1)] },
    { dayOfWeek: 2, mealType: "DINNER", notes: "Mid-week special", picks: [makeItem(chapati, 3), makeItem(chicken ?? paneer ?? soya ?? dal, 1)] },
    // Thu
    { dayOfWeek: 3, mealType: "BREAKFAST", notes: "PG breakfast", picks: [makeItem(upma, 1), makeItem(egg ?? banana, 2)] },
    { dayOfWeek: 3, mealType: "LUNCH", notes: "PG lunch", picks: [makeItem(rice, 1), makeItem(dal, 1), makeItem(curd, 1)] },
    { dayOfWeek: 3, mealType: "DINNER", notes: "PG dinner", picks: [makeItem(chapati, 3), makeItem(dal, 1), makeItem(palya, 1)] },
    // Fri
    { dayOfWeek: 4, mealType: "BREAKFAST", notes: "PG breakfast", picks: [makeItem(idli, 3), makeItem(sambar, 1)] },
    { dayOfWeek: 4, mealType: "LUNCH", notes: "PG lunch", picks: [makeItem(rice, 1), makeItem(sambar, 1), makeItem(palya, 1)] },
    { dayOfWeek: 4, mealType: "EVENING_SNACK", notes: "Quick snack", picks: [makeItem(banana, 1), makeItem(peanut, 1)] },
    { dayOfWeek: 4, mealType: "DINNER", notes: "PG dinner", picks: [makeItem(chapati, 3), makeItem(egg ?? paneer ?? dal, 2)] },
    // Sat
    { dayOfWeek: 5, mealType: "BREAKFAST", notes: "Weekend breakfast", picks: [makeItem(dosa, 2), makeItem(sambar, 1), makeItem(egg, 2)] },
    { dayOfWeek: 5, mealType: "LUNCH", notes: "Weekend lunch", picks: [makeItem(rice, 1), makeItem(dal, 1), makeItem(curd, 1)] },
    { dayOfWeek: 5, mealType: "DINNER", notes: "Weekend dinner", picks: [makeItem(chapati, 3), makeItem(soya ?? dal, 1)] },
    // Sun
    { dayOfWeek: 6, mealType: "BREAKFAST", notes: "Sunday breakfast", picks: [makeItem(poha ?? idli, 1), makeItem(banana, 1)] },
    { dayOfWeek: 6, mealType: "LUNCH", notes: "Sunday special", picks: [makeItem(rice, 1), makeItem(chicken ?? paneer ?? soya ?? dal, 1), makeItem(curd, 1)] },
    { dayOfWeek: 6, mealType: "DINNER", notes: "Light Sunday dinner", picks: [makeItem(chapati, 2), makeItem(dal, 1)] },
  ];

  const out: StarterMenuSlotPlan[] = [];
  for (const t of templates) {
    const items = t.picks.filter((x): x is NonNullable<typeof x> => x !== null);
    if (items.length === 0) continue;
    // Deduplicate same foodId within a slot
    const seen = new Set<string>();
    const deduped = items.filter((item) => {
      if (seen.has(item.foodId)) return false;
      seen.add(item.foodId);
      return true;
    });
    out.push({
      weekIndex: 0,
      dayOfWeek: t.dayOfWeek,
      mealType: t.mealType,
      notes: t.notes,
      items: deduped,
    });
  }
  return out;
}
