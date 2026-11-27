import { describe, expect, it } from "vitest";
import {
  computeExerciseProgression,
  computeWeeklyWorkoutSummary,
  qualifiesForStrengthHabit,
} from "../src/domain/workouts.js";

describe("workouts domain", () => {
  it("qualifies only COMPLETED STRENGTH sessions for the strength_training habit", () => {
    expect(qualifiesForStrengthHabit("STRENGTH", "COMPLETED")).toBe(true);
    expect(qualifiesForStrengthHabit("STRENGTH", "INCOMPLETE")).toBe(false);
    expect(qualifiesForStrengthHabit("STRENGTH", "CANCELLED")).toBe(false);
    expect(qualifiesForStrengthHabit("WALKING", "COMPLETED")).toBe(false);
    expect(qualifiesForStrengthHabit("CARDIO", "COMPLETED")).toBe(false);
  });

  it("summarizes weekly workouts and excludes incomplete/cancelled sessions", () => {
    const summary = computeWeeklyWorkoutSummary(
      [
        { id: "1", logDate: "2026-11-23", category: "STRENGTH", status: "COMPLETED", durationMinutes: 35 },
        { id: "2", logDate: "2026-11-24", category: "WALKING", status: "COMPLETED", durationMinutes: 25 },
        { id: "3", logDate: "2026-11-25", category: "STRENGTH", status: "INCOMPLETE", durationMinutes: 15 },
      ],
      "2026-11-23",
      "2026-11-29",
      3
    );

    expect(summary.totalSessions).toBe(2);
    expect(summary.strengthSessions).toBe(1);
    expect(summary.walkingSessions).toBe(1);
    expect(summary.totalDurationMinutes).toBe(60);
    expect(summary.strengthTarget).toBe(3);
  });

  it("computes exercise progression excluding warmup sets when working sets exist", () => {
    const points = computeExerciseProgression(
      [
        {
          id: "w1",
          logDate: "2026-11-20",
          status: "COMPLETED",
          exercises: [
            {
              exerciseId: "ex-pushup",
              sets: [
                { reps: 5, weightKg: null, durationSeconds: null, distanceMeters: null, isWarmup: true },
                { reps: 12, weightKg: null, durationSeconds: null, distanceMeters: null, isWarmup: false },
                { reps: 12, weightKg: null, durationSeconds: null, distanceMeters: null, isWarmup: false },
              ],
            },
          ],
        },
        {
          id: "w2",
          logDate: "2026-11-24",
          status: "COMPLETED",
          exercises: [
            {
              exerciseId: "ex-pushup",
              sets: [
                { reps: 15, weightKg: 5, durationSeconds: null, distanceMeters: null, isWarmup: false },
              ],
            },
          ],
        },
      ],
      "ex-pushup"
    );

    expect(points).toHaveLength(2);
    expect(points[0]?.setsCount).toBe(2);
    expect(points[0]?.totalReps).toBe(24);
    expect(points[1]?.maxReps).toBe(15);
    expect(points[1]?.totalVolumeKg).toBe(75);
  });
});
