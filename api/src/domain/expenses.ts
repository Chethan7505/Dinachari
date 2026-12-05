/**
 * Pure domain logic for Food Expenses & Monthly Budget comparison.
 * Zero database access.
 */

export type ExpenseCategoryKey =
  | "GROCERIES"
  | "PG_MESS"
  | "EATING_OUT"
  | "SUPPLEMENTS"
  | "PROTEIN_STAPLES"
  | "FRUITS_VEG"
  | "DAIRY"
  | "OTHER";

export interface ExpenseInput {
  amountInr: number;
  category: ExpenseCategoryKey;
}

export interface CategorySpend {
  category: ExpenseCategoryKey;
  amountInr: number;
  pctOfTotal: number;
}

export interface MonthlyExpenseSummary {
  totalSpentInr: number;
  monthlyBudgetInr: number | null;
  remainingInr: number | null;
  budgetUsedPct: number | null;
  byCategory: CategorySpend[];
}

/**
 * Summarizes monthly food expenses in INR and compares against `monthlyBudgetInr`.
 */
export function summarizeMonthlyExpenses(
  entries: ReadonlyArray<ExpenseInput>,
  monthlyBudgetInr: number | null
): MonthlyExpenseSummary {
  const totalSpentInr = Number(
    entries.reduce((sum, e) => sum + e.amountInr, 0).toFixed(2)
  );

  const catTotals = new Map<ExpenseCategoryKey, number>();
  for (const e of entries) {
    catTotals.set(e.category, (catTotals.get(e.category) ?? 0) + e.amountInr);
  }

  const byCategory: CategorySpend[] = Array.from(catTotals.entries())
    .map(([category, amt]) => ({
      category,
      amountInr: Number(amt.toFixed(2)),
      pctOfTotal: totalSpentInr > 0 ? Math.round((amt / totalSpentInr) * 100) : 0,
    }))
    .sort((a, b) => b.amountInr - a.amountInr);

  const remainingInr =
    monthlyBudgetInr !== null ? Number((monthlyBudgetInr - totalSpentInr).toFixed(2)) : null;
  const budgetUsedPct =
    monthlyBudgetInr !== null && monthlyBudgetInr > 0
      ? Math.round((totalSpentInr / monthlyBudgetInr) * 100)
      : null;

  return {
    totalSpentInr,
    monthlyBudgetInr,
    remainingInr,
    budgetUsedPct,
    byCategory,
  };
}

export interface ExpenseHistoryInput {
  id: string;
  logDate: string; // YYYY-MM-DD
  itemName: string;
  amountInr: number;
  category: ExpenseCategoryKey;
  vendor: string | null;
  linkedQuantity: number | null;
  linkedUnit: string | null;
  proteinPer100: number | null;
  foodBasis: "G" | "ML" | null;
}

export interface ItemPriceHistorySummary {
  itemKey: string;
  itemName: string;
  latestDate: string;
  latestAmountInr: number;
  previousAmountInr: number | null;
  pctChange: number | null;
  avgAmountInr: number;
  purchaseCount: number;
  history: Array<{ date: string; amountInr: number; vendor: string | null }>;
}

export interface ProteinValueInsight {
  itemName: string;
  lastPurchaseDate: string;
  amountInr: number;
  estimatedTotalProteinG: number;
  inrPer10gProtein: number;
  proteinPer100Inr: number;
  note: string;
}

function normalizeItemName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function convertLinkedQtyToBasis(quantity: number, unit: string, basis: "G" | "ML"): number | null {
  const u = unit.trim().toLowerCase();
  if (basis === "G") {
    if (u === "g" || u === "gm" || u === "gms" || u === "gram" || u === "grams") return quantity;
    if (u === "kg" || u === "kgs") return quantity * 1000;
  }
  if (basis === "ML") {
    if (u === "ml") return quantity;
    if (u === "l" || u === "litre" || u === "litres" || u === "liter" || u === "liters") {
      return quantity * 1000;
    }
  }
  return null;
}

/**
 * Pure price-history & cost-per-protein analytics (approx.).
 * Never invents protein values when a purchase lacks linked weight/volume or protein data.
 */
export function computeProteinValueAndPriceHistory(
  entries: ReadonlyArray<ExpenseHistoryInput>
): {
  priceHistory: ItemPriceHistorySummary[];
  proteinValueRanking: ProteinValueInsight[];
} {
  const byKey = new Map<string, ExpenseHistoryInput[]>();
  for (const e of entries) {
    const key = normalizeItemName(e.itemName);
    if (!key) continue;
    const list = byKey.get(key) ?? [];
    list.push(e);
    byKey.set(key, list);
  }

  const priceHistory: ItemPriceHistorySummary[] = [];
  const proteinValueRanking: ProteinValueInsight[] = [];

  for (const [itemKey, rawList] of byKey.entries()) {
    const sorted = [...rawList].sort((a, b) => a.logDate.localeCompare(b.logDate));
    const latest = sorted[sorted.length - 1]!;
    const prev = sorted.length >= 2 ? sorted[sorted.length - 2]! : null;
    const avg =
      sorted.reduce((sum, item) => sum + item.amountInr, 0) / Math.max(1, sorted.length);
    const pctChange =
      prev && prev.amountInr > 0
        ? Math.round(((latest.amountInr - prev.amountInr) / prev.amountInr) * 100)
        : null;

    priceHistory.push({
      itemKey,
      itemName: latest.itemName,
      latestDate: latest.logDate,
      latestAmountInr: Number(latest.amountInr.toFixed(2)),
      previousAmountInr: prev ? Number(prev.amountInr.toFixed(2)) : null,
      pctChange,
      avgAmountInr: Number(avg.toFixed(2)),
      purchaseCount: sorted.length,
      history: sorted.slice(-6).map((s) => ({
        date: s.logDate,
        amountInr: Number(s.amountInr.toFixed(2)),
        vendor: s.vendor,
      })),
    });

    // Compute approximate ₹ per 10g protein from latest entry that has valid linked quantity & protein
    for (let i = sorted.length - 1; i >= 0; i -= 1) {
      const candidate = sorted[i]!;
      if (
        candidate.amountInr > 0 &&
        candidate.linkedQuantity &&
        candidate.linkedQuantity > 0 &&
        candidate.linkedUnit &&
        candidate.proteinPer100 &&
        candidate.proteinPer100 > 0 &&
        candidate.foodBasis
      ) {
        const basisQty = convertLinkedQtyToBasis(
          candidate.linkedQuantity,
          candidate.linkedUnit,
          candidate.foodBasis
        );
        if (basisQty && basisQty > 0) {
          const estimatedTotalProteinG = (basisQty / 100) * candidate.proteinPer100;
          if (estimatedTotalProteinG >= 5) {
            const inrPer10gProtein = Number(
              ((candidate.amountInr / estimatedTotalProteinG) * 10).toFixed(1)
            );
            const proteinPer100Inr = Number(
              ((estimatedTotalProteinG / candidate.amountInr) * 100).toFixed(1)
            );
            proteinValueRanking.push({
              itemName: candidate.itemName,
              lastPurchaseDate: candidate.logDate,
              amountInr: Number(candidate.amountInr.toFixed(2)),
              estimatedTotalProteinG: Math.round(estimatedTotalProteinG),
              inrPer10gProtein,
              proteinPer100Inr,
              note: `approx. from ${candidate.linkedQuantity} ${candidate.linkedUnit}`,
            });
            break;
          }
        }
      }
    }
  }

  priceHistory.sort((a, b) => {
    if (b.purchaseCount !== a.purchaseCount) return b.purchaseCount - a.purchaseCount;
    return b.latestDate.localeCompare(a.latestDate);
  });

  proteinValueRanking.sort((a, b) => a.inrPer10gProtein - b.inrPer10gProtein);

  return {
    priceHistory: priceHistory.slice(0, 12),
    proteinValueRanking: proteinValueRanking.slice(0, 10),
  };
}

