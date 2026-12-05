/**
 * Pure domain logic for Open Food Facts barcode lookup validation and normalization.
 * Data license: Open Database License (ODbL 1.0) — always show attribution and
 * require user confirmation before saving as a custom food.
 */

export const OPEN_FOOD_FACTS_ATTRIBUTION = "Open Food Facts (ODbL)";

export interface BarcodeProductSuggestion {
  barcode: string;
  name: string;
  brand: string | null;
  category:
    | "PROTEIN"
    | "FRUIT"
    | "VEGETABLE"
    | "DAIRY"
    | "PULSE"
    | "GRAIN"
    | "NUTS_SEEDS"
    | "PREPARED_DISH"
    | "SUPPLEMENT"
    | "OTHER";
  dietType: "VEG" | "EGG" | "NON_VEG";
  basis: "G" | "ML";
  prepType: "NO_COOK" | "KETTLE" | "STOVE" | "READY_TO_EAT";
  servingLabel: string;
  servingAmountInBasis: number;
  nutrients: {
    kcal: number | null;
    protein: number | null;
    carbs: number | null;
    fat: number | null;
    fibre: number | null;
    calcium: number | null;
    iron: number | null;
    potassium: number | null;
  };
  reference: string;
  confidence: "LABEL";
  source: string;
  attribution: string;
}

export function isValidBarcode(code: string): boolean {
  return /^\d{8,14}$/.test(code.trim());
}

function asFiniteNumber(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
    return Math.round(val * 100) / 100;
  }
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return Math.round(parsed * 100) / 100;
    }
  }
  return null;
}

function parseServingAmount(rawServing: unknown, basis: "G" | "ML"): {
  label: string;
  amount: number;
} {
  if (typeof rawServing === "string" && rawServing.trim()) {
    const cleaned = rawServing.trim().slice(0, 50);
    const match = cleaned.match(/(\d+(?:\.\d+)?)\s*(g|gm|grams?|ml)\b/i);
    if (match && match[1]) {
      const num = Number(match[1]);
      if (Number.isFinite(num) && num > 0 && num <= 2000) {
        return { label: cleaned, amount: num };
      }
    }
  }
  return basis === "ML"
    ? { label: "1 glass (200 ml)", amount: 200 }
    : { label: "1 serving (30 g)", amount: 30 };
}

function inferCategory(tags: string[], name: string): BarcodeProductSuggestion["category"] {
  const hay = `${tags.join(" ")} ${name}`.toLowerCase();
  if (hay.includes("whey") || hay.includes("protein powder") || hay.includes("supplement")) {
    return "SUPPLEMENT";
  }
  if (hay.includes("milk") || hay.includes("paneer") || hay.includes("curd") || hay.includes("yogurt") || hay.includes("dahi") || hay.includes("cheese")) {
    return "DAIRY";
  }
  if (hay.includes("peanut") || hay.includes("almond") || hay.includes("nut") || hay.includes("seed") || hay.includes("chikki")) {
    return "NUTS_SEEDS";
  }
  if (hay.includes("oats") || hay.includes("muesli") || hay.includes("bread") || hay.includes("rice") || hay.includes("atta") || hay.includes("poha") || hay.includes("cereal")) {
    return "GRAIN";
  }
  if (hay.includes("dal") || hay.includes("chana") || hay.includes("soya") || hay.includes("lentil") || hay.includes("beans")) {
    return "PULSE";
  }
  if (hay.includes("protein") || hay.includes("egg") || hay.includes("tofu") || hay.includes("chicken") || hay.includes("fish")) {
    return "PROTEIN";
  }
  if (hay.includes("fruit") || hay.includes("banana") || hay.includes("apple")) {
    return "FRUIT";
  }
  return "OTHER";
}

function inferDietType(tags: string[], name: string): BarcodeProductSuggestion["dietType"] {
  const hay = `${tags.join(" ")} ${name}`.toLowerCase();
  if (hay.includes("chicken") || hay.includes("mutton") || hay.includes("fish") || hay.includes("tuna") || hay.includes("meat")) {
    return "NON_VEG";
  }
  if (hay.includes("egg") && !hay.includes("eggless")) {
    return "EGG";
  }
  return "VEG";
}

/**
 * Normalizes a raw Open Food Facts v2 API JSON payload into a reviewable suggestion.
 * Returns null if the product is missing or lacks a usable name.
 */
export function normalizeOpenFoodFactsProduct(
  barcode: string,
  payload: unknown
): BarcodeProductSuggestion | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  if (root["status"] !== 1 || !root["product"] || typeof root["product"] !== "object") {
    return null;
  }

  const product = root["product"] as Record<string, unknown>;
  const rawName =
    (typeof product["product_name"] === "string" && product["product_name"].trim()) ||
    (typeof product["product_name_en"] === "string" && product["product_name_en"].trim()) ||
    (typeof product["generic_name"] === "string" && product["generic_name"].trim()) ||
    "";

  if (!rawName) return null;

  const brand =
    typeof product["brands"] === "string" && product["brands"].trim()
      ? product["brands"].split(",")[0]?.trim().slice(0, 60) || null
      : null;

  const displayName =
    brand && !rawName.toLowerCase().includes(brand.toLowerCase())
      ? `${brand} ${rawName}`.slice(0, 120)
      : rawName.slice(0, 120);

  const nutriments =
    product["nutriments"] && typeof product["nutriments"] === "object"
      ? (product["nutriments"] as Record<string, unknown>)
      : {};

  const categoriesTags = Array.isArray(product["categories_tags"])
    ? product["categories_tags"].filter((t): t is string => typeof t === "string")
    : [];

  const quantityStr = typeof product["quantity"] === "string" ? product["quantity"] : "";
  const isLiquid =
    /\b\d+\s*(ml|l)\b/i.test(quantityStr) ||
    categoriesTags.some((t) => /beverages|milks|drinks|juices/i.test(t));
  const basis: "G" | "ML" = isLiquid ? "ML" : "G";

  const kcal =
    asFiniteNumber(nutriments["energy-kcal_100g"]) ??
    asFiniteNumber(nutriments["energy-kcal"]) ??
    (asFiniteNumber(nutriments["energy_100g"]) !== null
      ? Math.round(((asFiniteNumber(nutriments["energy_100g"]) ?? 0) / 4.184) * 10) / 10
      : null);

  const protein = asFiniteNumber(nutriments["proteins_100g"]);
  const carbs = asFiniteNumber(nutriments["carbohydrates_100g"]);
  const fat = asFiniteNumber(nutriments["fat_100g"]);
  const fibre = asFiniteNumber(nutriments["fiber_100g"]);

  // OFF calcium/iron/potassium are often in grams; convert to mg if unit is g or value looks like grams
  const convertToMg = (key: string): number | null => {
    const val = asFiniteNumber(nutriments[`${key}_100g`]);
    if (val === null) return null;
    const unit = String(nutriments[`${key}_unit`] ?? "").toLowerCase();
    if (unit === "mg") return val;
    // Open Food Facts standardizes *_100g mineral fields in grams
    return Math.round(val * 1000 * 100) / 100;
  };

  const serving = parseServingAmount(product["serving_size"], basis);
  const category = inferCategory(categoriesTags, displayName);
  const dietType = inferDietType(categoriesTags, displayName);

  return {
    barcode: barcode.trim(),
    name: displayName,
    brand,
    category,
    dietType,
    basis,
    prepType: "READY_TO_EAT",
    servingLabel: serving.label,
    servingAmountInBasis: serving.amount,
    nutrients: {
      kcal,
      protein,
      carbs,
      fat,
      fibre,
      calcium: convertToMg("calcium"),
      iron: convertToMg("iron"),
      potassium: convertToMg("potassium"),
    },
    reference: `Open Food Facts (ODbL) · Barcode ${barcode.trim()}`,
    confidence: "LABEL",
    source: "OPEN_FOOD_FACTS",
    attribution: OPEN_FOOD_FACTS_ATTRIBUTION,
  };
}
