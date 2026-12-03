import { describe, expect, it } from "vitest";
import {
  buildAnalyticsReport,
  computePeriodAnalytics,
  getMonthlyPeriodBounds,
  getWeeklyPeriodBounds,
  type AnalyticsPeriodInput,
} from "../src/domain/analytics.js";

function makeBaseInput(overrides: Partial<AnalyticsPeriodInput> = {}): AnalyticsPeriodInput {
  return {
    period: "weekly",
    startDate: "2026-11-23",
    endDate: "2026-11-29",
    timezone: "Asia/Kolkata",
    habits: [
      { key: "protein", label: "Protein", kind: "DAILY", targetCount: null },
      { key: "strength_training", label: "Strength training", kind: "WEEKLY", targetCount: 3 },
    ],
    habitLogs: [],
    hydrationEntries: [],
    targets: {
      waterMl: 2500,
      proteinG: 80,
      fibreG: 30,
      kcal: 2000,
      weightKg: 65,
      sleepMin: 450,
    },
    meals: [],
    weightEntries: [],
    sleepEntries: [],
    outdoorEntries: [],
    checkins: [],
    supplementLogs: [],
    workoutSessions: [],
    expenses: [],
    monthlyFoodBudgetInr: 8000,
    wasteEntries: [],
    ...overrides,
  };
}

describe("Analytics domain logic", () => {
  it("computes Monday-Sunday weekly bounds and calendar monthly bounds", () => {
    const wk = getWeeklyPeriodBounds("2026-11-26"); // Thursday
    expect(wk.startDate).toBe("2026-11-23");
    expect(wk.endDate).toBe("2026-11-29");
    expect(wk.prevStartDate).toBe("2026-11-16");
    expect(wk.prevEndDate).toBe("2026-11-22");
    expect(wk.totalDays).toBe(7);

    const mo = getMonthlyPeriodBounds("2026-01");
    expect(mo.startDate).toBe("2026-01-01");
    expect(mo.endDate).toBe("2026-01-31");
    expect(mo.prevStartDate).toBe("2025-12-01");
    expect(mo.prevEndDate).toBe("2025-12-31");
    expect(mo.totalDays).toBe(31);
  });

  it("returns null averages and hasEnoughData=false on empty/sparse data", () => {
    const empty = computePeriodAnalytics(makeBaseInput());
    expect(empty.dataQuality.hasEnoughData).toBe(false);
    expect(empty.habitsAndHydration.avgDailyWaterMl).toBeNull();
    expect(empty.nutritionAndMeals.avgDailyProteinG).toBeNull();
    expect(empty.nutritionAndMeals.avgSatisfaction).toBeNull();
    expect(empty.nutritionAndMeals.avgFullness).toBeNull();
    expect(empty.health.weight.avgKg).toBeNull();
    expect(empty.health.sleep.avgDurationMinutes).toBeNull();
    expect(empty.health.sleep.avgBedtime).toBeNull();
    expect(empty.supplementsAndWorkouts.supplements.adherencePct).toBeNull();

    // 4 days in weekly mode -> still below 5-day threshold
    const sparse = computePeriodAnalytics(
      makeBaseInput({
        habitLogs: [
          { habitKey: "protein", logDate: "2026-11-23" },
          { habitKey: "protein", logDate: "2026-11-24" },
          { habitKey: "protein", logDate: "2026-11-25" },
          { habitKey: "protein", logDate: "2026-11-26" },
        ],
      })
    );
    expect(sparse.dataQuality.activeDays).toBe(4);
    expect(sparse.dataQuality.hasEnoughData).toBe(false);
  });

  it("keeps satisfaction/fullness separate, excludes SKIPPED supplements from TAKEN, and computes circular sleep mean", () => {
    const current = makeBaseInput({
      habitLogs: [
        { habitKey: "protein", logDate: "2026-11-23" },
        { habitKey: "protein", logDate: "2026-11-24" },
        { habitKey: "protein", logDate: "2026-11-25" },
        { habitKey: "protein", logDate: "2026-11-26" },
        { habitKey: "protein", logDate: "2026-11-27" },
        { habitKey: "strength_training", logDate: "2026-11-24" },
      ],
      hydrationEntries: [
        { logDate: "2026-11-23", amountMl: 2600 },
        { logDate: "2026-11-24", amountMl: 2000 },
      ],
      meals: [
        {
          logDate: "2026-11-23",
          satisfaction: 5,
          fullness: 2,
          items: [{ nutrients: { protein_g: 40, fibre_g: 10, energy_kcal: 600 } }],
        },
        {
          logDate: "2026-11-24",
          satisfaction: 3,
          fullness: 4,
          items: [{ nutrients: { protein_g: 60, fibre_g: null, energy_kcal: 800 } }],
        },
      ],
      // 23:30 IST (18:00 UTC) and 00:30 IST (19:00 UTC) -> circular mean 00:00 IST
      sleepEntries: [
        {
          logDate: "2026-11-23",
          sleepStart: new Date("2026-11-23T18:00:00.000Z"),
          wakeAt: new Date("2026-11-24T01:30:00.000Z"),
          durationMinutes: 450,
        },
        {
          logDate: "2026-11-24",
          sleepStart: new Date("2026-11-24T19:00:00.000Z"),
          wakeAt: new Date("2026-11-25T02:30:00.000Z"),
          durationMinutes: 450,
        },
      ],
      supplementLogs: [
        { logDate: "2026-11-23", status: "TAKEN" },
        { logDate: "2026-11-24", status: "TAKEN" },
        { logDate: "2026-11-25", status: "SKIPPED" },
      ],
      workoutSessions: [
        { logDate: "2026-11-24", category: "STRENGTH", durationMinutes: 45 },
        { logDate: "2026-11-26", category: "CARDIO", durationMinutes: 30 },
      ],
      weightEntries: [
        { logDate: "2026-11-23", measuredAt: new Date("2026-11-23T02:00:00Z"), weightKg: 66 },
      ],
      expenses: [
        { logDate: "2026-11-23", amountInr: 450, category: "GROCERIES" },
      ],
      wasteEntries: [
        { logDate: "2026-11-25", quantityDelta: -200 },
      ],
    });

    const previous = makeBaseInput({
      startDate: "2026-11-16",
      endDate: "2026-11-22",
      weightEntries: [
        { logDate: "2026-11-18", measuredAt: new Date("2026-11-18T02:00:00Z"), weightKg: 67 },
      ],
      expenses: [
        { logDate: "2026-11-18", amountInr: 300, category: "GROCERIES" },
      ],
    });

    const report = buildAnalyticsReport(current, previous);
    expect(report.current.dataQuality.hasEnoughData).toBe(true);
    expect(report.current.nutritionAndMeals.isEstimate).toBe(true);
    expect(report.current.nutritionAndMeals.avgSatisfaction).toBe(4);
    expect(report.current.nutritionAndMeals.avgFullness).toBe(3);
    expect(report.current.nutritionAndMeals.avgDailyProteinG).toBe(50);
    expect(report.current.nutritionAndMeals.missingDataItemCount).toBe(1);
    expect(report.current.health.sleep.avgBedtime).toBe("00:00");
    expect(report.current.supplementsAndWorkouts.supplements.takenCount).toBe(2);
    expect(report.current.supplementsAndWorkouts.supplements.skippedCount).toBe(1);
    expect(report.current.supplementsAndWorkouts.supplements.adherencePct).toBe(67);
    expect(report.current.supplementsAndWorkouts.workouts.strengthSessions).toBe(1);
    expect(report.current.expensesAndInventory.wasteEntryCount).toBe(1);
    expect(report.current.expensesAndInventory.wasteTotalQty).toBe(200);
    expect(report.comparison.weightAvgDeltaKg).toBe(-1);
    expect(report.comparison.spentDeltaInr).toBe(150);
  });

  it("enforces fruits>=2 threshold, counts only DAILY habits in dailyTrend, and summarizes activity", () => {
    const summary = computePeriodAnalytics(
      makeBaseInput({
        habits: [
          { key: "protein", label: "Protein", kind: "DAILY", targetCount: null },
          { key: "fruits", label: "Fruits", kind: "DAILY", targetCount: null },
          { key: "strength_training", label: "Strength training", kind: "WEEKLY", targetCount: 3 },
        ],
        habitLogs: [
          { habitKey: "protein", logDate: "2026-11-23", quantity: 1, source: "MANUAL" },
          { habitKey: "fruits", logDate: "2026-11-23", quantity: 1, source: "MANUAL" },
          { habitKey: "strength_training", logDate: "2026-11-23", quantity: 1, source: "SYSTEM" },
          { habitKey: "fruits", logDate: "2026-11-24", quantity: 2, source: "MANUAL" },
        ],
        activitySummaries: [
          { logDate: "2026-11-23", steps: 8000, distanceMeters: 5600, restingHeartRateBpm: 60, spo2Pct: 98 },
          { logDate: "2026-11-24", steps: 10000, distanceMeters: 7000, restingHeartRateBpm: 64, spo2Pct: 99 },
        ],
      })
    );

    const day23 = summary.dailySeries.find((d) => d.date === "2026-11-23");
    const day24 = summary.dailySeries.find((d) => d.date === "2026-11-24");
    // Day 23: protein done (1), fruits qty=1 (NOT done), weekly strength_training excluded -> 1
    expect(day23?.habitsCompleted).toBe(1);
    // Day 24: fruits qty=2 (done) -> 1
    expect(day24?.habitsCompleted).toBe(1);

    expect(summary.health.activity).toEqual({
      daysLogged: 2,
      avgSteps: 9000,
      avgDistanceMeters: 6300,
      avgRestingHrBpm: 62,
    });
  });
});
