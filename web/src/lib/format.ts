const INVARIANT_UNITS = new Set(["g", "kg", "ml", "l", "kcal", "cm"]);

const IRREGULAR_PLURALS: Record<string, [string, string]> = {
  serving: ["serving", "servings"],
  servings: ["serving", "servings"],
  glass: ["glass", "glasses"],
  glasses: ["glass", "glasses"],
  day: ["day", "days"],
  days: ["day", "days"],
  year: ["year", "years"],
  years: ["year", "years"],
};

/**
 * Formats a numeric value with a unit using proper singular/plural forms:
 * e.g. (1, "servings") -> "1 serving", (2, "servings") -> "2 servings", (1, "g") -> "1 g".
 */
export function formatQuantity(value: number, unit: string): string {
  const trimmed = unit.trim();
  const lower = trimmed.toLowerCase();

  if (INVARIANT_UNITS.has(lower)) {
    return `${value} ${trimmed}`;
  }

  const irregular = IRREGULAR_PLURALS[lower];
  if (irregular) {
    const label = Math.abs(value) === 1 ? irregular[0] : irregular[1];
    return `${value} ${label}`;
  }

  if (Math.abs(value) === 1 && lower.endsWith("s") && lower.length > 1) {
    return `${value} ${trimmed.slice(0, -1)}`;
  }

  return `${value} ${trimmed}`;
}

/**
 * Formats an ISO YYYY-MM-DD date string into a readable form like "7 May 2005".
 */
export function formatReadableDate(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return "";
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== isoDate) {
    return "";
  }
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Normalizes decimal input (converts comma to dot) and parses a finite number, or null if empty.
 */
export function parseDecimalInput(raw: string): number | null {
  const normalized = raw.trim().replace(/,/g, ".");
  if (normalized === "") return null;
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return Number.NaN;
  return Number(normalized);
}

/**
 * Formats a meal item's quantity and serving unit cleanly, avoiding awkward
 * strings like "1 2 egg".
 * Examples:
 * - (2, "1 egg") -> "2 eggs"
 * - (3, "1 idli") -> "3 idlis"
 * - (1, "2 eggs") -> "2 eggs"
 * - (2, "2 eggs") -> "2 × 2 eggs"
 * - (150, "g") -> "150 g"
 */
export function formatMealItemQuantity(quantity: number, unit: string): string {
  const trimmed = unit.trim();
  const onePrefixMatch = /^1\s+(.+)$/.exec(trimmed);
  if (onePrefixMatch) {
    const noun = onePrefixMatch[1]!.trim();
    if (Math.abs(quantity) === 1) {
      return `1 ${noun}`;
    }
    const lower = noun.toLowerCase();
    if (INVARIANT_UNITS.has(lower) || lower.endsWith("s")) {
      return `${quantity} ${noun}`;
    }
    return `${quantity} ${noun}s`;
  }

  const numPrefixMatch = /^(\d+(?:\.\d+)?)\s+(.+)$/.exec(trimmed);
  if (numPrefixMatch) {
    if (Math.abs(quantity) === 1) {
      return trimmed;
    }
    return `${quantity} × ${trimmed}`;
  }

  return formatQuantity(quantity, trimmed);
}

/**
 * Returns today's calendar date as YYYY-MM-DD in the browser's local timezone
 * (avoids UTC drift from `new Date().toISOString().slice(0, 10)` around midnight).
 */
export function todayIsoLocal(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

