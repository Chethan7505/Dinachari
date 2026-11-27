import { describe, expect, it } from "vitest";
import { aggregateHabitQuantitiesByDate } from "../src/domain/habits.js";
import {
  circularMeanTimeMinutes,
  computeOutdoorWeeklyTotal,
  computeSleepStats,
  computeWeightStats,
  formatMinutesAsHHMM,
} from "../src/domain/health.js";

describe("health domain", () => {
  it("computes Monday-start weekly & monthly weight averages, deltas, target distance, and age-aware BMI", () => {
    const entries = [
      // Week 1: Mon 2026-11-16 .. Sun 2026-11-22
      { logDate: "2026-11-16", measuredAt: new Date("2026-11-16T02:00:00Z"), weightKg: 70.0 },
      { logDate: "2026-11-20", measuredAt: new Date("2026-11-20T02:00:00Z"), weightKg: 69.0 },
      // Week 2: Mon 2026-11-23 .. Sun 2026-11-29
      { logDate: "2026-11-24", measuredAt: new Date("2026-11-24T02:00:00Z"), weightKg: 68.5 },
      { logDate: "2026-11-27", measuredAt: new Date("2026-11-27T02:00:00Z"), weightKg: 68.0 },
    ];

    const stats = computeWeightStats(entries, {
      targetWeightKg: 65,
      heightCm: 175,
      ageYears: 25,
    });

    expect(stats.weeklyAverages).toHaveLength(2);
    expect(stats.weeklyAverages[0]?.weekStart).toBe("2026-11-16");
    expect(stats.weeklyAverages[0]?.avgKg).toBe(69.5);
    expect(stats.weeklyAverages[1]?.weekStart).toBe("2026-11-23");
    expect(stats.weeklyAverages[1]?.avgKg).toBe(68.25);

    expect(stats.changeFromPreviousWeekKg).toBe(-1.25);
    expect(stats.changeSinceStartKg).toBe(-2.0);
    expect(stats.distanceFromTargetKg).toBe(3.0);
    expect(stats.monthlyAverages[0]?.month).toBe("2026-11");
    expect(stats.bmi?.category).toBe("NORMAL");

    // Under 20 age rule: BMI category suppressed
    const teenStats = computeWeightStats(entries, { heightCm: 175, ageYears: 18 });
    expect(teenStats.bmi?.category).toBeNull();
    expect(teenStats.bmi?.limitationNote).toContain("20");
  });

  it("computes circular mean for bedtimes around midnight (23:30 and 00:30 -> 00:00)", () => {
    const mean = circularMeanTimeMinutes([23 * 60 + 30, 0 * 60 + 30]);
    expect(mean).toBe(0);
    expect(formatMinutesAsHHMM(mean!)).toBe("00:00");

    const sleepStats = computeSleepStats(
      [
        {
          sleepStart: new Date("2026-11-25T18:00:00Z"), // 23:30 IST
          wakeAt: new Date("2026-11-26T01:30:00Z"),     // 07:00 IST
          durationMinutes: 450,
        },
        {
          sleepStart: new Date("2026-11-26T19:00:00Z"), // 00:30 IST
          wakeAt: new Date("2026-11-27T02:30:00Z"),     // 08:00 IST
          durationMinutes: 450,
        },
      ],
      "Asia/Kolkata"
    );

    expect(sleepStats.avgDurationMinutes).toBe(450);
    expect(sleepStats.avgBedtime).toBe("00:00");
    expect(sleepStats.avgWakeTime).toBe("07:30");
  });

  it("sums weekly outdoor minutes within week bounds", () => {
    const total = computeOutdoorWeeklyTotal(
      [
        { logDate: "2026-11-22", minutes: 30 }, // previous Sunday
        { logDate: "2026-11-23", minutes: 15 },
        { logDate: "2026-11-27", minutes: 20 },
      ],
      "2026-11-23",
      "2026-11-29"
    );
    expect(total).toBe(35);
  });

  it("reconciles derived weight_recordings logs with manual +1 without double counting", () => {
    const d = new Date("2026-11-27T00:00:00.000Z");

    // 1. Manual +1 + derived weight entry on same date -> counts once (1)
    const both = aggregateHabitQuantitiesByDate([
      { habitKey: "weight_recordings", logDate: d, quantity: 1, source: "MANUAL" },
      {
        habitKey: "weight_recordings",
        logDate: d,
        quantity: 1,
        source: "SYSTEM",
        sourceRecordId: "w-1",
      },
    ]);
    expect(both.get("weight_recordings")?.get("2026-11-27")).toBe(1);

    // 2. Only manual +1 -> counts once (1)
    const manualOnly = aggregateHabitQuantitiesByDate([
      { habitKey: "weight_recordings", logDate: d, quantity: 1, source: "MANUAL" },
    ]);
    expect(manualOnly.get("weight_recordings")?.get("2026-11-27")).toBe(1);
  });
});
