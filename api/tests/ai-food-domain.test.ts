import { describe, expect, it } from "vitest";
import {
  checkDailyAiQuota,
  matchAiItemsToFoods,
  parseAiFoodResponse,
  type CandidateFoodForMatch,
} from "../src/domain/aiFood.js";

describe("AI Food domain logic", () => {
  it("parses JSON wrapped in markdown fences and clamps quantities", () => {
    const raw = `\`\`\`json
    {
      "items": [
        { "name": "Idli", "quantity": 3, "unit": "piece", "confidence": "HIGH", "estimatedKcal": 180 },
        { "name": "Sambar", "quantity": 1, "unit": "katori", "confidence": "MEDIUM" }
      ],
      "notes": "South Indian breakfast"
    }
    \`\`\``;
    const parsed = parseAiFoodResponse(raw);
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]?.name).toBe("Idli");
    expect(parsed.items[0]?.confidence).toBe("HIGH");
    expect(parsed.notes).toBe("South Indian breakfast");
  });

  it("rejects malformed JSON or empty items", () => {
    expect(() => parseAiFoodResponse("not json")).toThrow();
    expect(() => parseAiFoodResponse(JSON.stringify({ items: [] }))).toThrow();
  });

  it("matches detected items to DB foods and servings and flags unmatched items", () => {
    const foods: CandidateFoodForMatch[] = [
      {
        id: "f-idli",
        name: "Idli (Steamed)",
        aliases: ["idli", "idlis"],
        basis: "PER_100G",
        servings: [{ id: "s1", label: "1 piece (40 g)", amountInBasis: 40, isDefault: true }],
      },
      {
        id: "f-egg",
        name: "Boiled Egg",
        aliases: ["egg", "boiled eggs"],
        basis: "PER_100G",
        servings: [{ id: "s2", label: "1 large egg (50 g)", amountInBasis: 50, isDefault: true }],
      },
    ];

    const matched = matchAiItemsToFoods(
      [
        { name: "3 idlis", quantity: 3, unit: "piece", confidence: "HIGH" },
        { name: "boiled eggs", quantity: 2, unit: "egg", confidence: "HIGH" },
        { name: "dragonfruit smoothie", quantity: 1, unit: "glass", confidence: "LOW" },
      ],
      foods
    );

    expect(matched[0]?.matchStatus).toBe("MATCHED");
    expect(matched[0]?.matchedFoodId).toBe("f-idli");
    expect(matched[0]?.suggestedUnit).toBe("1 piece (40 g)");

    expect(matched[1]?.matchStatus).toBe("MATCHED");
    expect(matched[1]?.matchedFoodId).toBe("f-egg");

    expect(matched[2]?.matchStatus).toBe("UNMATCHED");
    expect(matched[2]?.matchedFoodId).toBeNull();

    const liquidMatched = matchAiItemsToFoods(
      [{ name: "Toned Milk", quantity: 250, unit: "ml", confidence: "HIGH" }],
      [
        {
          id: "f-milk",
          name: "Toned Milk",
          aliases: ["milk"],
          basis: "ML",
          servings: [],
        },
      ]
    );
    expect(liquidMatched[0]?.matchStatus).toBe("MATCHED");
    expect(liquidMatched[0]?.suggestedUnit).toBe("ml");
  });

  it("computes daily AI quota accurately", () => {
    expect(checkDailyAiQuota(0, 10)).toEqual({ allowed: true, used: 0, remaining: 10, limit: 10 });
    expect(checkDailyAiQuota(9, 10)).toEqual({ allowed: true, used: 9, remaining: 1, limit: 10 });
    expect(checkDailyAiQuota(10, 10)).toEqual({ allowed: false, used: 10, remaining: 0, limit: 10 });
    expect(checkDailyAiQuota(15, 10)).toEqual({ allowed: false, used: 15, remaining: 0, limit: 10 });
  });
});
