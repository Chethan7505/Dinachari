import { describe, expect, it } from "vitest";
import { isValidBarcode, normalizeOpenFoodFactsProduct } from "../src/domain/barcode.js";
import { computeProteinValueAndPriceHistory } from "../src/domain/expenses.js";
import { computeRecipeNutrition } from "../src/domain/recipes.js";

describe("Batch 3 pure domain logic", () => {
  it("computes recipe per-serving and per-100g nutrition while preserving unknown nutrients as null", () => {
    const result = computeRecipeNutrition(
      [
        {
          foodName: "Rolled Oats",
          dietType: "VEG",
          basis: "G",
          servings: [{ label: "1 cup", amountInBasis: 80 }],
          nutrients: [
            { nutrientKey: "kcal", amountPer100: 380 },
            { nutrientKey: "protein", amountPer100: 13 },
          ],
          quantity: 1,
          unitLabel: "1 cup",
        },
        {
          foodName: "Whole Egg",
          dietType: "EGG",
          basis: "G",
          servings: [{ label: "1 egg", amountInBasis: 50 }],
          nutrients: [
            { nutrientKey: "kcal", amountPer100: 155 },
            { nutrientKey: "protein", amountPer100: 13 },
          ],
          quantity: 2,
          unitLabel: "1 egg",
        },
      ],
      2
    );

    expect(result.dietType).toBe("EGG");
    expect(result.effectiveTotalGrams).toBe(180);
    expect(result.servingGrams).toBe(90);
    // Oats: 304 kcal + 10.4g P; 2 Eggs (100g): 155 kcal + 13g P => Total 459 kcal, 23.4g P
    expect(result.totalNutrients["kcal"]).toBe(459);
    expect(result.perServingNutrients["kcal"]).toBe(229.5);
    expect(result.perServingNutrients["protein"]).toBe(11.7);
    // Unknown nutrients like vit_d remain null (never 0) and appear in unknownKeys
    expect(result.perServingNutrients["vit_d"]).toBeNull();
    expect(result.unknownKeys).toContain("vit_d");
  });

  it("validates barcodes strictly and normalizes Open Food Facts responses with ODbL attribution", () => {
    expect(isValidBarcode("8901491101837")).toBe(true);
    expect(isValidBarcode("1234")).toBe(false);
    expect(isValidBarcode("8901491101837/../../etc")).toBe(false);

    const parsed = normalizeOpenFoodFactsProduct("8901491101837", {
      status: 1,
      product: {
        product_name: "Roasted Peanut Butter",
        brands: "Pintola, India",
        serving_size: "32 g",
        categories_tags: ["en:peanut-butters"],
        nutriments: {
          "energy-kcal_100g": 620,
          proteins_100g: 30,
          carbohydrates_100g: 18,
          fat_100g: 49,
          fiber_100g: 8,
        },
      },
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.name).toBe("Pintola Roasted Peanut Butter");
    expect(parsed?.category).toBe("NUTS_SEEDS");
    expect(parsed?.servingAmountInBasis).toBe(32);
    expect(parsed?.nutrients.protein).toBe(30);
    expect(parsed?.nutrients.calcium).toBeNull();
    expect(parsed?.attribution).toContain("ODbL");
  });

  it("ranks protein-per-rupee value and computes item price history deltas accurately", () => {
    const insights = computeProteinValueAndPriceHistory([
      {
        id: "e1",
        logDate: "2026-11-01",
        itemName: "Soya Chunks",
        amountInr: 50,
        category: "PROTEIN_STAPLES",
        vendor: "DMart",
        linkedQuantity: 200,
        linkedUnit: "g",
        proteinPer100: 52,
        foodBasis: "G",
      },
      {
        id: "e2",
        logDate: "2026-11-20",
        itemName: "Soya Chunks",
        amountInr: 55,
        category: "PROTEIN_STAPLES",
        vendor: "Local Kirana",
        linkedQuantity: 200,
        linkedUnit: "g",
        proteinPer100: 52,
        foodBasis: "G",
      },
      {
        id: "e3",
        logDate: "2026-11-18",
        itemName: "Paneer",
        amountInr: 90,
        category: "DAIRY",
        vendor: "Nandini",
        linkedQuantity: 200,
        linkedUnit: "g",
        proteinPer100: 18,
        foodBasis: "G",
      },
      {
        id: "e4",
        logDate: "2026-11-19",
        itemName: "PG Mess Fee",
        amountInr: 3000,
        category: "PG_MESS",
        vendor: null,
        linkedQuantity: null,
        linkedUnit: null,
        proteinPer100: null,
        foodBasis: null,
      },
    ]);

    // Soya chunks: 104g protein for ₹55 => ~₹5.3 / 10g P; Paneer: 36g protein for ₹90 => ₹25 / 10g P
    expect(insights.proteinValueRanking.length).toBe(2);
    expect(insights.proteinValueRanking[0]?.itemName).toBe("Soya Chunks");
    expect(insights.proteinValueRanking[0]?.inrPer10gProtein).toBeLessThan(
      insights.proteinValueRanking[1]!.inrPer10gProtein
    );

    const soyaHistory = insights.priceHistory.find((p) => p.itemName === "Soya Chunks");
    expect(soyaHistory?.purchaseCount).toBe(2);
    expect(soyaHistory?.latestAmountInr).toBe(55);
    expect(soyaHistory?.previousAmountInr).toBe(50);
    expect(soyaHistory?.pctChange).toBe(10);
  });
});
