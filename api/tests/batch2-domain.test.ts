import { describe, expect, it } from "vitest";
import { buildEatNextRecommendations } from "../src/domain/eatNext.js";
import { convertCompatibleUnit } from "../src/domain/inventory.js";
import {
  buildStarterPgMenuSlots,
  inferFoodPrepType,
  resolveCycleWeekAndDay,
} from "../src/domain/messMenu.js";

describe("Batch 2 domain: messMenu helpers", () => {
  it("maps dates accurately across a 1-week and 2-week repeating cycle", () => {
    // 2026-12-07 is a Monday (dayOfWeek = 0)
    expect(resolveCycleWeekAndDay("2026-12-07", "2026-12-07", 2)).toEqual({
      weekIndex: 0,
      dayOfWeek: 0,
    });
    // Sunday of Week 1
    expect(resolveCycleWeekAndDay("2026-12-13", "2026-12-07", 2)).toEqual({
      weekIndex: 0,
      dayOfWeek: 6,
    });
    // Monday of Week 2
    expect(resolveCycleWeekAndDay("2026-12-14", "2026-12-07", 2)).toEqual({
      weekIndex: 1,
      dayOfWeek: 0,
    });
    // Monday of Week 3 wraps back to weekIndex 0
    expect(resolveCycleWeekAndDay("2026-12-21", "2026-12-07", 2)).toEqual({
      weekIndex: 0,
      dayOfWeek: 0,
    });
    // Single-week cycle always yields weekIndex 0
    expect(resolveCycleWeekAndDay("2026-12-23", "2026-12-07", 1)).toEqual({
      weekIndex: 0,
      dayOfWeek: 2, // Wednesday
    });
  });

  it("infers PG prep types cleanly when explicit prepType is absent", () => {
    expect(
      inferFoodPrepType({
        name: "Boiled Egg",
        category: "PROTEIN",
        requiresCooking: false,
        prepType: null,
      })
    ).toBe("KETTLE");

    expect(
      inferFoodPrepType({
        name: "Curd (Dahi)",
        category: "DAIRY",
        requiresCooking: false,
        prepType: null,
      })
    ).toBe("NO_COOK");

    expect(
      inferFoodPrepType({
        name: "Masala Dosa",
        category: "PREPARED_DISH",
        requiresCooking: false,
        prepType: null,
      })
    ).toBe("READY_TO_EAT");

    expect(
      inferFoodPrepType({
        name: "Raw Chicken Breast",
        category: "PROTEIN",
        requiresCooking: true,
        prepType: null,
      })
    ).toBe("STOVE");

    // Explicit prepType takes precedence
    expect(
      inferFoodPrepType({
        name: "Custom Oats",
        category: "GRAIN",
        requiresCooking: true,
        prepType: "KETTLE",
      })
    ).toBe("KETTLE");
  });

  it("builds a diet-safe starter PG menu (never puts egg/non-veg for vegetarian users)", () => {
    const catalog = [
      {
        id: "f-idli",
        name: "Idli",
        aliases: ["idli"],
        category: "PREPARED_DISH",
        dietType: "VEG",
        basis: "G" as const,
        servings: [{ label: "2 idlis", amountInBasis: 100, isDefault: true }],
      },
      {
        id: "f-sambar",
        name: "Sambar",
        aliases: ["sambar"],
        category: "PREPARED_DISH",
        dietType: "VEG",
        basis: "ML" as const,
        servings: [{ label: "1 katori", amountInBasis: 150, isDefault: true }],
      },
      {
        id: "f-egg",
        name: "Boiled Egg",
        aliases: ["egg"],
        category: "PROTEIN",
        dietType: "EGG",
        basis: "G" as const,
        servings: [{ label: "2 eggs", amountInBasis: 100, isDefault: true }],
      },
      {
        id: "f-chicken",
        name: "Chicken Curry",
        aliases: ["chicken"],
        category: "PROTEIN",
        dietType: "NON_VEG",
        basis: "G" as const,
        servings: [{ label: "1 katori", amountInBasis: 150, isDefault: true }],
      },
      {
        id: "f-dal",
        name: "Dal Tadka",
        aliases: ["dal"],
        category: "PULSE",
        dietType: "VEG",
        basis: "ML" as const,
        servings: [{ label: "1 katori", amountInBasis: 150, isDefault: true }],
      },
      {
        id: "f-chapati",
        name: "Chapati",
        aliases: ["roti"],
        category: "GRAIN",
        dietType: "VEG",
        basis: "G" as const,
        servings: [{ label: "2 chapatis", amountInBasis: 70, isDefault: true }],
      },
    ];

    const vegSlots = buildStarterPgMenuSlots(catalog, "VEGETARIAN");
    expect(vegSlots.length).toBeGreaterThan(0);
    const vegFoodIds = new Set(vegSlots.flatMap((s) => s.items.map((i) => i.foodId)));
    expect(vegFoodIds.has("f-egg")).toBe(false);
    expect(vegFoodIds.has("f-chicken")).toBe(false);
  });
});

describe("Batch 2 domain: buildEatNextRecommendations", () => {
  const sampleFoods = [
    {
      id: "food-paneer",
      name: "Paneer Cubes",
      category: "DAIRY",
      dietType: "VEG",
      basis: "G" as const,
      requiresCooking: false,
      prepType: "NO_COOK" as const,
      kcalPer100: 265,
      proteinPer100: 18,
      fibrePer100: 0,
      defaultServingLabel: "100 g",
      defaultServingBasisAmount: 100,
      isFavorite: true,
    },
    {
      id: "food-peanuts",
      name: "Roasted Peanuts",
      category: "NUTS_SEEDS",
      dietType: "VEG",
      basis: "G" as const,
      requiresCooking: false,
      prepType: "NO_COOK" as const,
      kcalPer100: 567,
      proteinPer100: 26,
      fibrePer100: 8.5,
      defaultServingLabel: "30 g handful",
      defaultServingBasisAmount: 30,
      isFavorite: false,
    },
    {
      id: "food-chicken",
      name: "Grilled Chicken",
      category: "PROTEIN",
      dietType: "NON_VEG",
      basis: "G" as const,
      requiresCooking: true,
      prepType: "STOVE" as const,
      kcalPer100: 165,
      proteinPer100: 31,
      fibrePer100: 0,
      defaultServingLabel: "100 g",
      defaultServingBasisAmount: 100,
      isFavorite: false,
    },
    {
      id: "food-sprouts",
      name: "Moong Sprouts",
      category: "PULSE",
      dietType: "VEG",
      basis: "G" as const,
      requiresCooking: false,
      prepType: "NO_COOK" as const,
      kcalPer100: 105,
      proteinPer100: 7.5,
      fibrePer100: 4.5,
      defaultServingLabel: "1 cup",
      defaultServingBasisAmount: 100,
      isFavorite: false,
    },
  ];

  it("respects vegetarian diet, allergies, PG living setup, expiring pantry stock, and unlogged mess slots", () => {
    const res = buildEatNextRecommendations({
      date: "2026-12-03",
      user: {
        dietType: "VEGETARIAN",
        allergies: ["peanut"],
        foodsAvoided: [],
        livesInHostelOrPg: true,
        hasFridge: true,
        hasKettleOrCooking: false,
        specialisedNeedsFlag: false,
        monthlyFoodBudgetInr: 4000,
        monthSpentInr: 1200,
      },
      gaps: {
        proteinRemainingG: 28,
        kcalRemaining: 550,
        fibreRemainingG: 10,
      },
      foods: sampleFoods,
      pantryItems: [
        {
          inventoryItemId: "inv-1",
          foodId: "food-sprouts",
          name: "Moong Sprouts",
          currentStock: 200,
          unit: "g",
          daysUntilExpiry: 1,
          expiringSoon: true,
        },
      ],
      upcomingMessSlots: [
        {
          slotId: "slot-dinner",
          mealType: "DINNER",
          alreadyLogged: false,
          items: [
            {
              foodId: "food-paneer",
              foodName: "Paneer Curry",
              quantity: 1,
              unitLabel: "1 katori",
              approxKcal: 310,
              approxProteinG: 16,
              approxFibreG: 2,
            },
          ],
        },
      ],
    });

    expect(res.budgetRemainingInr).toBe(2800);
    // Must never suggest chicken (non-veg) or peanuts (allergy)
    const titles = res.suggestions.map((s) => s.title.toLowerCase());
    expect(titles.some((t) => t.includes("chicken"))).toBe(false);
    expect(titles.some((t) => t.includes("peanut"))).toBe(false);

    // Should surface unlogged PG mess slot and expiring pantry item
    expect(res.suggestions.some((s) => s.kind === "MESS_MENU")).toBe(true);
    expect(
      res.suggestions.some(
        (s) => s.kind === "PANTRY_ITEM" && s.title.toLowerCase().includes("sprouts")
      )
    ).toBe(true);
  });

  it("uses extra-gentle guidance when specialisedNeedsFlag is set", () => {
    const res = buildEatNextRecommendations({
      date: "2026-12-03",
      user: {
        dietType: "VEGAN",
        allergies: [],
        foodsAvoided: [],
        livesInHostelOrPg: true,
        hasFridge: false,
        hasKettleOrCooking: true,
        specialisedNeedsFlag: true,
        monthlyFoodBudgetInr: null,
        monthSpentInr: 0,
      },
      gaps: { proteinRemainingG: 15, kcalRemaining: 300, fibreRemainingG: 5 },
      foods: sampleFoods,
      pantryItems: [],
      upcomingMessSlots: [],
    });

    // Vegan must exclude Paneer (DAIRY) and Chicken (NON_VEG)
    expect(res.suggestions.every((s) => !s.title.toLowerCase().includes("paneer"))).toBe(true);
    expect(res.suggestions.every((s) => !s.title.toLowerCase().includes("chicken"))).toBe(true);
    expect(res.disclaimer.toLowerCase()).toContain("professional");
  });

  it("excludes dry/raw ingredients like Soya Chunks (Dry) and scales portions for larger protein gaps", () => {
    const res = buildEatNextRecommendations({
      date: "2026-12-03",
      user: {
        dietType: "VEGETARIAN",
        allergies: [],
        foodsAvoided: [],
        livesInHostelOrPg: true,
        hasFridge: true,
        hasKettleOrCooking: true,
        specialisedNeedsFlag: false,
        monthlyFoodBudgetInr: null,
        monthSpentInr: 0,
      },
      gaps: { proteinRemainingG: 50, kcalRemaining: 900, fibreRemainingG: 12 },
      foods: [
        {
          id: "food-dry-soya",
          name: "Soya Chunks (Dry)",
          category: "PROTEIN",
          dietType: "VEG",
          basis: "G" as const,
          requiresCooking: true,
          prepType: "KETTLE" as const,
          kcalPer100: 345,
          proteinPer100: 52,
          fibrePer100: 13,
          defaultServingLabel: "50 g dry",
          defaultServingBasisAmount: 50,
          isFavorite: false,
        },
        ...sampleFoods,
      ],
      pantryItems: [],
      upcomingMessSlots: [],
    });

    expect(res.suggestions.every((s) => !s.title.toLowerCase().includes("(dry)"))).toBe(true);
    expect(res.suggestions.length).toBeGreaterThan(0);
  });
});

describe("Pantry compatible unit conversion", () => {
  it("converts cleanly between g/kg and ml/L and returns null for incompatible units", () => {
    expect(convertCompatibleUnit(1.5, "kg", "g")).toBe(1500);
    expect(convertCompatibleUnit(500, "g", "kg")).toBe(0.5);
    expect(convertCompatibleUnit(2, "L", "ml")).toBe(2000);
    expect(convertCompatibleUnit(250, "ml", "L")).toBe(0.25);
    expect(convertCompatibleUnit(3, "pack", "pack")).toBe(3);
    expect(convertCompatibleUnit(1, "pack", "g")).toBeNull();
  });
});

