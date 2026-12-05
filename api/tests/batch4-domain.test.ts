import { describe, expect, it } from "vitest";
import { computeGentleWeightCheckpoints } from "../src/domain/health.js";
import {
  DEFAULT_WATER_PRESETS_ML,
  normalizeWaterPresets,
  resolveActiveLifeMode,
  summarizeWeeklyHabitPatterns,
} from "../src/domain/lifeModes.js";
import { computeSupplementRefillStatus } from "../src/domain/supplements.js";
import { computeExercisePrsAndLastSession } from "../src/domain/workouts.js";

describe("Batch 4 pure domain logic", () => {
  describe("resolveActiveLifeMode", () => {
    it("resolves open-ended, bounded, and latest-created active life modes while ignoring deleted periods", () => {
      const periods = [
        {
          id: "p1",
          mode: "EXAM_WEEK" as const,
          startDate: "2026-12-01",
          endDate: "2026-12-07",
          pauseReminders: false,
          softenTargets: true,
          note: "Finals",
          deletedAt: null,
          createdAt: new Date("2026-12-01T08:00:00.000Z"),
        },
        {
          id: "p2",
          mode: "SICK_REST" as const,
          startDate: "2026-12-03",
          endDate: null,
          pauseReminders: true,
          softenTargets: true,
          note: "Mild fever",
          deletedAt: null,
          createdAt: new Date("2026-12-03T08:00:00.000Z"),
        },
        {
          id: "p3",
          mode: "TRAVEL" as const,
          startDate: "2026-12-03",
          endDate: "2026-12-05",
          pauseReminders: true,
          softenTargets: true,
          note: "Deleted",
          deletedAt: new Date("2026-12-03T09:00:00.000Z"),
          createdAt: new Date("2026-12-03T08:30:00.000Z"),
        },
      ];

      // Before any mode
      expect(resolveActiveLifeMode(periods, "2026-11-30")).toBeNull();

      // Bounded EXAM_WEEK active on Dec 2
      const dec2 = resolveActiveLifeMode(periods, "2026-12-02");
      expect(dec2?.mode).toBe("EXAM_WEEK");
      expect(dec2?.pauseReminders).toBe(false);

      // Latest non-deleted wins on Dec 4 (SICK_REST beats EXAM_WEEK and ignores deleted TRAVEL)
      const dec4 = resolveActiveLifeMode(periods, "2026-12-04");
      expect(dec4?.mode).toBe("SICK_REST");
      expect(dec4?.pauseReminders).toBe(true);
      expect(dec4?.gentleNote.toLowerCase()).toContain("doctor");
    });
  });

  describe("summarizeWeeklyHabitPatterns", () => {
    it("summarizes most consistent habits and recurring skip context tags strictly within the week", () => {
      const habits = [
        { key: "protein", label: "Protein", kind: "DAILY" as const, isActive: true },
        { key: "fruits", label: "Fruits", kind: "DAILY" as const, isActive: true },
        { key: "dairy", label: "Milk / Curd", kind: "DAILY" as const, isActive: true },
      ];
      const logs = [
        { habitKey: "protein", logDate: "2026-11-30", quantity: 1 },
        { habitKey: "protein", logDate: "2026-12-01", quantity: 1 },
        { habitKey: "protein", logDate: "2026-12-02", quantity: 2 },
        { habitKey: "dairy", logDate: "2026-12-01", quantity: 1 },
        // Outside week window:
        { habitKey: "dairy", logDate: "2026-11-29", quantity: 1 },
      ];
      const skips = [
        { habitKey: "fruits", logDate: "2026-12-01", reasonTag: "OUT_OF_STOCK" },
        { habitKey: "fruits", logDate: "2026-12-02", reasonTag: "OUT_OF_STOCK" },
        { habitKey: "dairy", logDate: "2026-12-03", reasonTag: "NOT_IN_PG" },
      ];

      const summary = summarizeWeeklyHabitPatterns(
        habits,
        logs,
        skips,
        "2026-11-30",
        "2026-12-06"
      );

      expect(summary.totalHabitCheckIns).toBe(4);
      expect(summary.totalContextNotes).toBe(3);
      expect(summary.topConsistentHabits[0]).toEqual({
        habitKey: "protein",
        label: "Protein",
        daysCompleted: 3,
      });
      expect(summary.recurringContexts[0]).toEqual({
        habitKey: "fruits",
        habitLabel: "Fruits",
        reasonTag: "OUT_OF_STOCK",
        reasonLabel: "Out of stock",
        count: 2,
      });
      expect(summary.recurringContexts[1]?.reasonLabel).toBe("Not served in PG");
    });
  });

  describe("normalizeWaterPresets", () => {
    it("deduplicates, sorts ascending, clamps count to 2-4, and falls back to defaults if invalid", () => {
      expect(normalizeWaterPresets(null)).toEqual([...DEFAULT_WATER_PRESETS_ML]);
      expect(normalizeWaterPresets([250])).toEqual([...DEFAULT_WATER_PRESETS_ML]);
      expect(normalizeWaterPresets([1000, 250, 750, 250, 500, 1500])).toEqual([
        250, 500, 750, 1000,
      ]);
      expect(normalizeWaterPresets([10, 5000, 300, 700])).toEqual([300, 700]);
    });
  });

  describe("computeExercisePrsAndLastSession", () => {
    it("excludes warmup sets, ignores incomplete workouts, and tracks PRs and last session across metric types", () => {
      const hints = computeExercisePrsAndLastSession([
        {
          id: "s1",
          logDate: "2026-12-01",
          status: "COMPLETED",
          exercises: [
            {
              exerciseId: "ex-rows",
              exerciseName: "Dumbbell rows",
              metricType: "REPS",
              sets: [
                { reps: 15, weightKg: 25, durationSeconds: null, distanceMeters: null, isWarmup: true },
                { reps: 10, weightKg: 12.5, durationSeconds: null, distanceMeters: null, isWarmup: false },
                { reps: 8, weightKg: 15, durationSeconds: null, distanceMeters: null, isWarmup: false },
              ],
            },
            {
              exerciseId: "ex-plank",
              exerciseName: "Plank",
              metricType: "DURATION",
              sets: [{ reps: null, weightKg: null, durationSeconds: 75, distanceMeters: null, isWarmup: false }],
            },
          ],
        },
        {
          id: "s2",
          logDate: "2026-12-04",
          status: "COMPLETED",
          exercises: [
            {
              exerciseId: "ex-rows",
              exerciseName: "Dumbbell rows",
              metricType: "REPS",
              sets: [
                { reps: 12, weightKg: 12.5, durationSeconds: null, distanceMeters: null, isWarmup: false },
                { reps: 12, weightKg: 12.5, durationSeconds: null, distanceMeters: null, isWarmup: false },
              ],
            },
          ],
        },
        {
          id: "s3",
          logDate: "2026-12-05",
          status: "INCOMPLETE",
          exercises: [
            {
              exerciseId: "ex-rows",
              exerciseName: "Dumbbell rows",
              metricType: "REPS",
              sets: [{ reps: 10, weightKg: 99, durationSeconds: null, distanceMeters: null, isWarmup: false }],
            },
          ],
        },
      ]);

      const rows = hints.find((h) => h.exerciseId === "ex-rows");
      expect(rows).toBeDefined();
      expect(rows?.sessionsLogged).toBe(2);
      expect(rows?.bestWeightKg).toBe(15); // warmup 25kg & incomplete 99kg ignored
      expect(rows?.bestReps).toBe(12);
      expect(rows?.prSummary).toBe("15 kg");
      expect(rows?.lastSessionDate).toBe("2026-12-04");
      expect(rows?.lastSessionSummary).toBe("2×12 @ 12.5 kg");

      const plank = hints.find((h) => h.exerciseId === "ex-plank");
      expect(plank?.bestDurationSeconds).toBe(75);
      expect(plank?.prSummary).toBe("1m 15s");
    });
  });

  describe("computeGentleWeightCheckpoints", () => {
    it("generates calm stepping stones for GAIN goals", () => {
      const res = computeGentleWeightCheckpoints({
        startWeightKg: 56,
        currentAvgWeightKg: 57.6,
        targetWeightKg: 62,
        goalDirection: "GAIN",
        specialisedNeedsFlag: false,
      });

      expect(res.mode).toBe("GAIN_STEPS");
      expect(res.checkpoints.map((c) => c.kg)).toEqual([57, 58, 59, 60, 61, 62]);
      expect(res.checkpoints[0]?.reached).toBe(true);
      expect(res.checkpoints[1]?.isNext).toBe(true);
      expect(res.nextCheckpointKg).toBe(58);
      expect(res.progressPct).toBe(27);
    });

    it("hides weight-loss checkpoints when specialisedNeedsFlag is true", () => {
      const res = computeGentleWeightCheckpoints({
        startWeightKg: 70,
        currentAvgWeightKg: 68,
        targetWeightKg: 62,
        goalDirection: "LOSE",
        specialisedNeedsFlag: true,
      });

      expect(res.mode).toBe("GENTLE_HIDDEN");
      expect(res.checkpoints).toEqual([]);
    });

    it("uses a gentle ±1.2 kg comfort band for MAINTAIN goals", () => {
      const res = computeGentleWeightCheckpoints({
        startWeightKg: 64,
        currentAvgWeightKg: 64.5,
        targetWeightKg: 64,
        goalDirection: "MAINTAIN",
      });

      expect(res.mode).toBe("MAINTAIN_BAND");
      expect(res.progressPct).toBe(100);
    });
  });

  describe("computeSupplementRefillStatus", () => {
    it("estimates days remaining from active schedules while ignoring paused and as-needed schedules", () => {
      const status = computeSupplementRefillStatus({
        servingsRemaining: 10,
        lowStockThreshold: 12,
        activeSchedules: [
          { doseQuantity: 1, frequency: "DAILY", weekdays: [], isPaused: false },
          { doseQuantity: 1, frequency: "DAILY", weekdays: [], isPaused: false },
          { doseQuantity: 2, frequency: "DAILY", weekdays: [], isPaused: true },
          { doseQuantity: 1, frequency: "AS_NEEDED", weekdays: [], isPaused: false },
        ],
      });

      expect(status.servingsRemaining).toBe(10);
      expect(status.estimatedDaysLeft).toBe(5);
      expect(status.isLowStock).toBe(true);
    });

    it("returns null estimates when bottle tracking is not enabled", () => {
      const status = computeSupplementRefillStatus({
        servingsRemaining: null,
        lowStockThreshold: null,
        activeSchedules: [{ doseQuantity: 1, frequency: "DAILY", weekdays: [], isPaused: false }],
      });

      expect(status.estimatedDaysLeft).toBeNull();
      expect(status.isLowStock).toBe(false);
    });
  });
});
