import { describe, expect, it } from "vitest";
import {
  computeMealItemSnapshot,
  computeProteinGap,
  FULLNESS_LABELS,
  HABIT_CREDIT_RULES,
  SATISFACTION_LABELS,
  suggestedMealType,
  suggestHabitCredits,
} from "../src/domain/meals.js";

const SAMPLE_HABIT_DEFS = [
  { key: "protein", label: "Protein" },
  { key: "dairy", label: "Dairy" },
  { key: "fruits", label: "Fruits" },
  { key: "vegetables", label: "Vegetables" },
  { key: "pulses", label: "Pulses" },
  { key: "healthy_fats", label: "Healthy fats" },
  { key: "leafy_greens", label: "Green leafy vegetables" },
  { key: "soya_chunks", label: "Soya chunks" },
  { key: "chicken_or_fish", label: "Chicken or fish" },
];

describe("meals domain", () => {
  it("suggests habit credits conservatively based on exact food categories", () => {
    const suggestions = suggestHabitCredits(
      [
        { foodId: "1", category: "PROTEIN", amountInBasis: 100, nameHint: "Boiled Egg" },
        { foodId: "2", category: "DAIRY", amountInBasis: 150, nameHint: "Curd" },
        // Prepared dishes must NOT auto-credit vegetable or protein habits
        { foodId: "3", category: "PREPARED_DISH", amountInBasis: 250, nameHint: "Vegetable Sambar" },
      ],
      {},
      SAMPLE_HABIT_DEFS
    );

    const keys = suggestions.filter((s) => s.suggested).map((s) => s.habitKey);
    expect(keys).toContain("protein");
    expect(keys).toContain("dairy");
    expect(keys).not.toContain("vegetables");
    expect(keys).not.toContain("chicken_or_fish");
  });

  it("matches leafy_greens only for actual leafy greens and not generic green vegetables", () => {
    const nonLeafy = suggestHabitCredits(
      [{ foodId: "1", category: "VEGETABLE", amountInBasis: 100, nameHint: "Green Peas & Green Beans" }],
      {},
      SAMPLE_HABIT_DEFS
    );
    expect(nonLeafy.find((s) => s.habitKey === "leafy_greens")?.suggested).toBeFalsy();

    const leafy = suggestHabitCredits(
      [{ foodId: "2", category: "VEGETABLE", amountInBasis: 100, nameHint: "Palak (Spinach)" }],
      {},
      SAMPLE_HABIT_DEFS
    );
    expect(leafy.find((s) => s.habitKey === "leafy_greens")?.suggested).toBe(true);
  });

  it("marks alreadyDone when today's habit log already meets the daily requirement", () => {
    const suggestions = suggestHabitCredits(
      [{ foodId: "1", category: "PROTEIN", amountInBasis: 120, nameHint: "Paneer" }],
      { protein: 1 },
      SAMPLE_HABIT_DEFS
    );

    const protein = suggestions.find((s) => s.habitKey === "protein");
    expect(protein).toBeDefined();
    expect(protein?.suggested).toBe(true);
    expect(protein?.alreadyDone).toBe(true);
  });

  it("requires 2 servings for fruits before marking alreadyDone", () => {
    const suggestions = suggestHabitCredits(
      [{ foodId: "1", category: "FRUIT", amountInBasis: 100, nameHint: "Banana" }],
      { fruits: 1 },
      SAMPLE_HABIT_DEFS
    );
    const fruits = suggestions.find((s) => s.habitKey === "fruits");
    expect(fruits?.suggested).toBe(true);
    expect(fruits?.alreadyDone).toBe(false);
  });

  it("produces an immutable point-in-time nutrient snapshot and tracks unknown keys", () => {
    const snapshot = computeMealItemSnapshot(
      {
        basis: "G",
        servings: [{ label: "1 egg", amountInBasis: 50, isDefault: true }],
        nutrients: [
          { nutrientKey: "kcal", amountPer100: 155 },
          { nutrientKey: "protein", amountPer100: 13 },
        ],
      },
      2,
      "1 egg",
      ["kcal", "protein", "fibre"]
    );

    expect(snapshot.basisAmount).toBe(100);
    expect(snapshot.nutrients.kcal).toBe(155);
    expect(snapshot.nutrients.protein).toBe(13);
    expect(snapshot.nutrients.fibre).toBeNull();
    expect(snapshot.unknownKeys).toEqual(["fibre"]);
  });

  it("computes rule-based protein gap options up to 3 reasonable portions while excluding uncooked raw items", () => {
    const gap = computeProteinGap(30, 60, [
      { name: "Soya Chunks", category: "PROTEIN", proteinPer100g: 52 },
      { name: "Paneer", category: "PROTEIN", proteinPer100g: 18 },
      { name: "Boiled Whole Egg", category: "PROTEIN", proteinPer100g: 13 },
      { name: "Toor Dal (raw)", category: "PULSE", proteinPer100g: 22 }, // uncooked raw -> excluded
      { name: "Milk", category: "DAIRY", proteinPer100g: 3.2 }, // needs > 500g -> skipped
    ]);

    expect(gap.gapG).toBe(30);
    expect(gap.options).toHaveLength(3);
    expect(gap.options.some((o) => o.foodName.includes("(raw)"))).toBe(false);
    expect(gap.options[0]?.foodName).toBe("Soya Chunks");
    expect(gap.options[0]?.quantityG).toBe(58);
  });

  it("filters protein gap options by dietType and foodsAvoided", () => {
    const foods = [
      { name: "Chicken Breast (Cooked)", category: "PROTEIN" as const, proteinPer100g: 31 },
      { name: "Boiled Whole Egg", category: "PROTEIN" as const, proteinPer100g: 13 },
      { name: "Paneer", category: "DAIRY" as const, proteinPer100g: 18 },
      { name: "Soya Chunks", category: "PROTEIN" as const, proteinPer100g: 52 },
      { name: "Toor Dal", category: "PULSE" as const, proteinPer100g: 22 },
    ];

    const eggetarian = computeProteinGap(10, 40, foods, { dietType: "EGGETARIAN" });
    expect(eggetarian.options.map((o) => o.foodName)).toEqual([
      "Boiled Whole Egg",
      "Paneer",
      "Soya Chunks",
    ]);

    const vegetarian = computeProteinGap(10, 40, foods, { dietType: "VEGETARIAN" });
    expect(vegetarian.options.map((o) => o.foodName)).toEqual([
      "Paneer",
      "Soya Chunks",
      "Toor Dal",
    ]);

    const vegan = computeProteinGap(10, 40, foods, {
      dietType: "VEGAN",
      foodsAvoided: ["soya"],
    });
    expect(vegan.options.map((o) => o.foodName)).toEqual(["Toor Dal"]);
  });

  it("keeps satisfaction and fullness labels separate and suggests meal types by hour", () => {
    expect(Object.keys(SATISFACTION_LABELS)).toHaveLength(5);
    expect(Object.keys(FULLNESS_LABELS)).toHaveLength(5);
    expect(HABIT_CREDIT_RULES.length).toBeGreaterThan(0);

    expect(suggestedMealType(7)).toBe("BREAKFAST");
    expect(suggestedMealType(9)).toBe("BREAKFAST");
    expect(suggestedMealType(10)).toBe("MORNING_SNACK");
    expect(suggestedMealType(13)).toBe("LUNCH");
    expect(suggestedMealType(16)).toBe("EVENING_SNACK");
    expect(suggestedMealType(20)).toBe("DINNER");
  });
});
