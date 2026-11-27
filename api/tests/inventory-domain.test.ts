import { describe, expect, it } from "vitest";
import { summarizeMonthlyExpenses } from "../src/domain/expenses.js";
import {
  classifyStockAlerts,
  computeCurrentStock,
  predictDepletion,
} from "../src/domain/inventory.js";

describe("inventory & expenses domain", () => {
  it("derives current stock from append-only ledger entries and clamps display at 0", () => {
    const res = computeCurrentStock([
      { quantityDelta: 1000 },
      { quantityDelta: -250 },
      { quantityDelta: -100 },
    ]);
    expect(res.rawBalance).toBe(650);
    expect(res.clampedStock).toBe(650);

    const overConsumed = computeCurrentStock([
      { quantityDelta: 100 },
      { quantityDelta: -150 },
    ]);
    expect(overConsumed.rawBalance).toBe(-50);
    expect(overConsumed.clampedStock).toBe(0);
  });

  it("estimates depletion days and run-out date from recent consumption", () => {
    const est = predictDepletion(
      [
        { entryType: "PURCHASE", quantityDelta: 1000, logDate: "2026-11-15" },
        { entryType: "CONSUMPTION", quantityDelta: -700, logDate: "2026-11-25" },
      ],
      300,
      "2026-11-27",
      14
    );

    expect(est).not.toBeNull();
    expect(est?.isEstimate).toBe(true);
    expect(est?.avgDailyConsumption).toBe(50); // 700 / 14
    expect(est?.estimatedDaysLeft).toBe(6);    // 300 / 50
    expect(est?.estimatedRunOutDate).toBe("2026-12-03");

    // Returns null when no consumption exists
    expect(
      predictDepletion([{ entryType: "PURCHASE", quantityDelta: 500, logDate: "2026-11-27" }], 500, "2026-11-27")
    ).toBeNull();
  });

  it("classifies lowStock, expiringSoon (within 3 days), and expired alerts", () => {
    const alerts = classifyStockAlerts(
      { lowStockThreshold: 200 },
      150,
      ["2026-11-29", "2026-12-10"],
      "2026-11-27"
    );
    expect(alerts.lowStock).toBe(true);
    expect(alerts.expiringSoon).toBe(true);
    expect(alerts.expired).toBe(false);

    const expired = classifyStockAlerts(
      { lowStockThreshold: 100 },
      200,
      ["2026-11-25"],
      "2026-11-27"
    );
    expect(expired.lowStock).toBe(false);
    expect(expired.expired).toBe(true);
  });

  it("summarizes monthly food expenses against monthlyFoodBudgetInr", () => {
    const summary = summarizeMonthlyExpenses(
      [
        { amountInr: 1200, category: "GROCERIES" },
        { amountInr: 800, category: "PROTEIN_STAPLES" },
        { amountInr: 500, category: "GROCERIES" },
      ],
      4000
    );

    expect(summary.totalSpentInr).toBe(2500);
    expect(summary.remainingInr).toBe(1500);
    expect(summary.budgetUsedPct).toBe(63);
    expect(summary.byCategory[0]?.category).toBe("GROCERIES");
    expect(summary.byCategory[0]?.amountInr).toBe(1700);
  });
});
