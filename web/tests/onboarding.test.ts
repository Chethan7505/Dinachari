import { describe, expect, it } from "vitest";
import {
  cmToFeetInches,
  feetInchesToCm,
  parseCommaSeparatedTags,
  step1AboutSchema,
  step2BodySchema,
  step3ActivityGoalSchema,
  step4FoodSchema,
  step5SituationSchema,
  targetEditValueSchema,
} from "../src/lib/onboardingSchema";

describe("Height unit conversions", () => {
  it("converts feet and inches to cm accurately", () => {
    expect(feetInchesToCm(5, 0)).toBe(152.4);
    expect(feetInchesToCm(5, 11)).toBe(180.3);
    expect(feetInchesToCm(6, 0)).toBe(182.9);
  });

  it("converts cm to feet and inches cleanly", () => {
    expect(cmToFeetInches(180)).toEqual({ feet: 5, inches: 11 });
    expect(cmToFeetInches(152.4)).toEqual({ feet: 5, inches: 0 });
    expect(cmToFeetInches(182.9)).toEqual({ feet: 6, inches: 0 });
  });
});

describe("Onboarding step Zod schemas", () => {
  it("validates Step 1 (About you) including optional sexForEquations", () => {
    const valid = step1AboutSchema.safeParse({
      displayName: "Chethan",
      dateOfBirth: "2005-05-01",
      genderIdentity: null,
      sexForEquations: null,
    });
    expect(valid.success).toBe(true);

    const invalidDate = step1AboutSchema.safeParse({
      displayName: "Chethan",
      dateOfBirth: "2005-02-30",
    });
    expect(invalidDate.success).toBe(false);
  });

  it("validates Step 2 (Body) bounds", () => {
    expect(
      step2BodySchema.safeParse({
        heightCm: 180,
        weightKg: 56,
        targetWeightKg: 62,
        waistCm: null,
      }).success
    ).toBe(true);

    expect(
      step2BodySchema.safeParse({
        heightCm: 40,
        weightKg: 56,
      }).success
    ).toBe(false);
  });

  it("validates Steps 3, 4, 5 and target editing", () => {
    expect(
      step3ActivityGoalSchema.safeParse({
        activityLevel: "LIGHT",
        goalDirection: "GAIN",
        goals: ["BUILD_MUSCLE", "CONSISTENT_ROUTINE"],
      }).success
    ).toBe(true);

    expect(
      step4FoodSchema.safeParse({
        dietType: "VEGETARIAN",
        allergies: parseCommaSeparatedTags("peanuts, , soy"),
        foodsAvoided: [],
        specialisedNeedsFlag: false,
      }).success
    ).toBe(true);

    expect(
      step5SituationSchema.safeParse({
        monthlyFoodBudgetInr: 4500,
        livesInHostelOrPg: true,
        hasFridge: false,
        hasKettleOrCooking: true,
      }).success
    ).toBe(true);

    expect(targetEditValueSchema.safeParse(2400).success).toBe(true);
    expect(targetEditValueSchema.safeParse(0).success).toBe(false);
  });
});
