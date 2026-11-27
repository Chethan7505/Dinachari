import { describe, expect, it } from "vitest";
import { computeNutrients, rankFoodSearch, sumNutrients } from "../src/domain/foods.js";

describe("Foods domain functions", () => {
  const idli = {
    basis: "G" as const,
    servings: [
      { label: "1 idli", amountInBasis: 40, isDefault: true },
      { label: "2 idlis", amountInBasis: 80 },
    ],
    nutrients: [
      { nutrientKey: "kcal", amountPer100: 146 },
      { nutrientKey: "protein", amountPer100: 4.5 },
    ],
  };

  it("computes nutrients from servings and grams while keeping missing nutrients null (never 0)", () => {
    const res = computeNutrients(idli, 2, "1 idli", ["kcal", "protein", "vit_b12"]);
    expect(res.basisAmount).toBe(80);
    expect(res.nutrients.kcal).toBe(116.8);
    expect(res.nutrients.protein).toBe(3.6);
    expect(res.nutrients.vit_b12).toBeNull();
    expect(res.missingNutrients).toEqual(["vit_b12"]);

    const byGrams = computeNutrients(idli, 100, "g", ["kcal", "protein"]);
    expect(byGrams.nutrients.kcal).toBe(146);
    expect(byGrams.nutrients.protein).toBe(4.5);
  });

  it("sums nutrients across items and tracks missingCounts accurately", () => {
    const item1 = { kcal: 116.8, protein: 3.6, iron: 0.64, vit_b12: null };
    const item2 = { kcal: 155, protein: 12.6, iron: null, vit_b12: null };

    const summed = sumNutrients([item1, item2]);
    expect(summed.totals.kcal).toBe(271.8);
    expect(summed.totals.protein).toBe(16.2);
    expect(summed.totals.iron).toBe(0.64);
    expect(summed.totals.vit_b12).toBeNull();
    expect(summed.missingCounts.iron).toBe(1);
    expect(summed.missingCounts.vit_b12).toBe(2);
    expect(summed.missingCounts.kcal).toBe(0);
  });

  it("ranks search results: exact > prefix > contains across name and aliases", () => {
    const items = [
      { name: "Tiffin Sambar", aliases: ["vegetable sambar"] },
      { name: "Bele Saru (Toor Dal Rasam)", aliases: ["bele saru", "rasam"] },
      { name: "Bisi Bele Bath", aliases: ["bisibelebath"] },
    ];

    const ranked = rankFoodSearch(items, "bele saru");
    expect(ranked[0]?.name).toBe("Bele Saru (Toor Dal Rasam)");

    const rankedPrefix = rankFoodSearch(items, "bisi");
    expect(rankedPrefix.map((x) => x.name)).toEqual(["Bisi Bele Bath"]);
  });
});
