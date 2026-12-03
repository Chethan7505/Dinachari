import { z } from "zod";
import type { AiConfidence, RawAiDetectedItem } from "../lib/ai/types.js";

const aiItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  quantity: z.coerce.number().positive().max(5000),
  unit: z.string().trim().min(1).max(40).default("serving"),
  confidence: z.enum(["HIGH", "MEDIUM", "LOW"]).default("MEDIUM"),
  estimatedKcal: z.coerce.number().nonnegative().max(10000).nullable().optional(),
  estimatedProteinG: z.coerce.number().nonnegative().max(1000).nullable().optional(),
  notes: z.string().trim().max(200).nullable().optional(),
});

const aiPayloadSchema = z.object({
  items: z.array(aiItemSchema).min(1).max(25),
  notes: z.string().trim().max(300).nullable().optional(),
});

/**
 * Strips optional markdown code fences and parses + validates AI JSON output.
 */
export function parseAiFoodResponse(rawContent: string): {
  items: RawAiDetectedItem[];
  notes: string | null;
} {
  let cleaned = rawContent.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  }

  let jsonObj: unknown;
  try {
    jsonObj = JSON.parse(cleaned);
  } catch {
    // Some vision models wrap JSON in brief prose; extract the outermost JSON object if present.
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        jsonObj = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        throw new Error("AI returned invalid JSON");
      }
    } else {
      throw new Error("AI returned invalid JSON");
    }
  }

  const parsed = aiPayloadSchema.safeParse(jsonObj);
  if (!parsed.success) {
    throw new Error("AI response did not match expected food item schema");
  }

  return {
    items: parsed.data.items.map((item) => ({
      name: item.name,
      quantity: Math.min(5000, Math.max(0.01, Number(item.quantity.toFixed(2)))),
      unit: item.unit,
      confidence: item.confidence,
      estimatedKcal: item.estimatedKcal ?? null,
      estimatedProteinG: item.estimatedProteinG ?? null,
      notes: item.notes ?? null,
    })),
    notes: parsed.data.notes ?? null,
  };
}

export interface CandidateFoodForMatch {
  id: string;
  name: string;
  aliases: string[];
  basis: "G" | "ML" | "PER_100G" | "PER_100ML";
  servings: Array<{
    id: string;
    label: string;
    amountInBasis: number;
    isDefault: boolean;
  }>;
}

export interface MatchedAiFoodDraftItem {
  detectedName: string;
  quantity: number;
  unit: string;
  confidence: AiConfidence;
  estimatedKcal: number | null;
  estimatedProteinG: number | null;
  notes: string | null;
  matchedFoodId: string | null;
  matchedFoodName: string | null;
  suggestedUnit: string;
  matchStatus: "MATCHED" | "UNMATCHED";
  isEstimate: true;
}

function normalizeTokenText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function singularize(word: string): string {
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith("es") && word.length > 3) return word.slice(0, -2);
  if (word.endsWith("s") && word.length > 2) return word.slice(0, -1);
  return word;
}

function scoreFoodMatch(detectedName: string, food: CandidateFoodForMatch): number {
  const query = normalizeTokenText(detectedName);
  if (!query) return 0;

  const candidates = [food.name, ...food.aliases].map(normalizeTokenText).filter(Boolean);
  let best = 0;

  const qWords = query.split(" ").map(singularize);

  for (const cand of candidates) {
    if (cand === query) return 100;
    const cWords = cand.split(" ").map(singularize);
    if (cWords.join(" ") === qWords.join(" ")) return 95;

    if (cand.includes(query) || query.includes(cand)) {
      best = Math.max(best, 75);
      continue;
    }

    const overlap = qWords.filter((w) => w.length >= 2 && cWords.includes(w)).length;
    if (overlap > 0) {
      const score = Math.round((overlap / Math.max(qWords.length, cWords.length)) * 70);
      best = Math.max(best, score);
    }
  }

  return best;
}

function pickClosestUnit(
  aiUnit: string,
  food: CandidateFoodForMatch
): string {
  const u = aiUnit.trim().toLowerCase();
  if (u === "g" || u === "gram" || u === "grams") return "g";
  if (u === "ml" || u === "milliliter" || u === "milliliters") return "ml";

  const exactServing = food.servings.find((s) => s.label.toLowerCase() === u);
  if (exactServing) return exactServing.label;

  const partialServing = food.servings.find(
    (s) => s.label.toLowerCase().includes(u) || u.includes(s.label.toLowerCase())
  );
  if (partialServing) return partialServing.label;

  const defaultServing = food.servings.find((s) => s.isDefault) ?? food.servings[0];
  if (defaultServing) return defaultServing.label;

  return food.basis === "ML" || food.basis === "PER_100ML" ? "ml" : "g";
}

/**
 * Matches AI-detected food items against Dinachari Food rows & FoodServings.
 */
export function matchAiItemsToFoods(
  aiItems: ReadonlyArray<RawAiDetectedItem>,
  candidateFoods: ReadonlyArray<CandidateFoodForMatch>
): MatchedAiFoodDraftItem[] {
  return aiItems.map((item) => {
    let bestFood: CandidateFoodForMatch | null = null;
    let bestScore = 0;

    for (const food of candidateFoods) {
      const score = scoreFoodMatch(item.name, food);
      if (score > bestScore) {
        bestScore = score;
        bestFood = food;
      }
    }

    if (bestFood && bestScore >= 40) {
      return {
        detectedName: item.name,
        quantity: item.quantity,
        unit: item.unit,
        confidence: item.confidence,
        estimatedKcal: item.estimatedKcal ?? null,
        estimatedProteinG: item.estimatedProteinG ?? null,
        notes: item.notes ?? null,
        matchedFoodId: bestFood.id,
        matchedFoodName: bestFood.name,
        suggestedUnit: pickClosestUnit(item.unit, bestFood),
        matchStatus: "MATCHED",
        isEstimate: true,
      };
    }

    return {
      detectedName: item.name,
      quantity: item.quantity,
      unit: item.unit,
      confidence: item.confidence,
      estimatedKcal: item.estimatedKcal ?? null,
      estimatedProteinG: item.estimatedProteinG ?? null,
      notes: item.notes ?? null,
      matchedFoodId: null,
      matchedFoodName: null,
      suggestedUnit: item.unit,
      matchStatus: "UNMATCHED",
      isEstimate: true,
    };
  });
}

export interface DailyAiQuotaStatus {
  allowed: boolean;
  used: number;
  remaining: number;
  limit: number;
}

export function checkDailyAiQuota(usedCount: number, dailyLimit: number): DailyAiQuotaStatus {
  const used = Math.max(0, Math.floor(usedCount));
  const limit = Math.max(1, Math.floor(dailyLimit));
  const remaining = Math.max(0, limit - used);
  return {
    allowed: used < limit,
    used,
    remaining,
    limit,
  };
}
