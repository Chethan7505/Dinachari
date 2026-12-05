import { describe, expect, it } from "vitest";
import {
  estimateRoutineDurationMinutes,
  generatePersonalizedWorkoutPlan,
  GUIDED_EXERCISE_CATALOG,
  normalizeUserWorkoutPlan,
  TRAINER_WORKOUT_ROUTINES,
  userWorkoutPlanSchema,
} from "../src/domain/workoutPlans.js";

describe("Guided Workout Plans & Trainer Library domain", () => {
  it("provides complete coaching metadata (benefits, form rules, breathing cues) on every exercise", () => {
    expect(GUIDED_EXERCISE_CATALOG.length).toBeGreaterThanOrEqual(25);
    const slugs = new Set<string>();
    for (const ex of GUIDED_EXERCISE_CATALOG) {
      expect(slugs.has(ex.slug)).toBe(false);
      slugs.add(ex.slug);
      expect(ex.benefits.length).toBeGreaterThan(0);
      expect(ex.formRules.length).toBeGreaterThanOrEqual(2);
      expect(ex.breathingCue.trim().length).toBeGreaterThan(10);
      expect(ex.inhalePhase.trim().length).toBeGreaterThan(0);
      expect(ex.exhalePhase.trim().length).toBeGreaterThan(0);
      expect(ex.safetyNote.trim().length).toBeGreaterThan(5);
    }
  });

  it("includes curated trainer-led routines across Strength, HIIT, Yoga, and Mobility", () => {
    const styles = new Set(TRAINER_WORKOUT_ROUTINES.map((r) => r.style));
    expect(styles.has("STRENGTH")).toBe(true);
    expect(styles.has("HIIT")).toBe(true);
    expect(styles.has("YOGA")).toBe(true);
    expect(styles.has("MOBILITY")).toBe(true);

    for (const routine of TRAINER_WORKOUT_ROUTINES) {
      expect(routine.exercises.length).toBeGreaterThan(0);
      expect(routine.estimatedMinutes).toBeGreaterThanOrEqual(5);
      expect(routine.estimatedMinutes).toBe(estimateRoutineDurationMinutes(routine.exercises));
    }
  });

  it("strictly respects equipment constraints for Home No-Equipment and Home Dumbbells plans", () => {
    const homeNoEquip = generatePersonalizedWorkoutPlan({
      equipmentAccess: "HOME_NO_EQUIPMENT",
      goalFocus: "STRENGTH_MUSCLE",
      daysPerWeek: 4,
      preferredMinutes: 25,
      experienceLevel: "BEGINNER",
    });

    expect(homeNoEquip.days).toHaveLength(7);
    const activeDays = homeNoEquip.days.filter((d) => !d.isRestDay);
    expect(activeDays).toHaveLength(4);
    for (const day of activeDays) {
      expect(day.estimatedMinutes).toBeGreaterThan(0);
      expect(day.exercises.length).toBeGreaterThan(0);
      for (const ex of day.exercises) {
        expect(ex.equipmentTier).toBe("HOME_NO_EQUIPMENT");
      }
    }

    const homeDumbbells = generatePersonalizedWorkoutPlan({
      equipmentAccess: "HOME_DUMBBELLS",
      goalFocus: "BALANCED",
      daysPerWeek: 5,
      preferredMinutes: 35,
      experienceLevel: "INTERMEDIATE",
    });

    expect(homeDumbbells.days.filter((d) => !d.isRestDay)).toHaveLength(5);
    for (const day of homeDumbbells.days) {
      for (const ex of day.exercises) {
        expect(ex.equipmentTier).not.toBe("GYM");
      }
    }
  });

  it("recalculates completion duration accurately when a user customizes or removes exercises", () => {
    const plan = generatePersonalizedWorkoutPlan({
      equipmentAccess: "GYM",
      goalFocus: "STRENGTH_MUSCLE",
      daysPerWeek: 3,
      preferredMinutes: 45,
      experienceLevel: "INTERMEDIATE",
    });

    const firstTrainingIdx = plan.days.findIndex((d) => !d.isRestDay);
    expect(firstTrainingIdx).toBeGreaterThanOrEqual(0);
    const origDay = plan.days[firstTrainingIdx]!;
    const origMinutes = origDay.estimatedMinutes;

    // Remove half the exercises and check normalized duration drops
    const trimmedExercises = origDay.exercises.slice(0, 1);
    const edited = {
      ...plan,
      days: plan.days.map((d, idx) =>
        idx === firstTrainingIdx
          ? { ...d, exercises: trimmedExercises, estimatedMinutes: 99 }
          : d
      ),
    };

    const parsed = userWorkoutPlanSchema.parse(edited);
    const normalized = normalizeUserWorkoutPlan({
      ...parsed,
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
    });
    expect(normalized.days[firstTrainingIdx]!.estimatedMinutes).toBe(
      estimateRoutineDurationMinutes(trimmedExercises)
    );
    expect(normalized.days[firstTrainingIdx]!.estimatedMinutes).toBeLessThan(origMinutes);

    // Emptying all exercises turns the day into a rest day with 0 min
    const emptied = normalizeUserWorkoutPlan({
      ...normalized,
      days: normalized.days.map((d, idx) =>
        idx === firstTrainingIdx ? { ...d, exercises: [] } : d
      ),
    });
    expect(emptied.days[firstTrainingIdx]!.isRestDay).toBe(true);
    expect(emptied.days[firstTrainingIdx]!.estimatedMinutes).toBe(0);
  });
});
