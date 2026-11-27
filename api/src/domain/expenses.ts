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
