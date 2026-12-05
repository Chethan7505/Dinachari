import { describe, expect, it } from "vitest";
import {
  bmiCategory,
  calcAge,
  calcBmi,
  calcBmr,
  calcTdee,
  suggestEnergyTarget,
  suggestStartingTargets,
} from "../src/domain/nutrition.js";

describe("Nutrition domain calculations", () => {
  it("matches the reference fixture: male, 21, 180 cm, 56 kg", () => {
    const dob = new Date("2005-05-01T00:00:00.000Z");
    const refDate = new Date("2026-11-27T00:00:00.000Z");
    const age = calcAge(dob, refDate);
    expect(age).toBe(21);

    const bmi = calcBmi(56, 180);
    expect(bmi).toBe(17.28);

    const assessment = bmiCategory(bmi, age);
    expect(assessment.category).toBe("UNDERWEIGHT");
    expect(assessment.isEstimate).toBe(true);
    expect(assessment.origin).toBe("CALCULATED");
    expect(assessment.asianThresholdNote).toContain("23.0");

    const bmr = calcBmr({
      weightKg: 56,
      heightCm: 180,
      ageYears: age,
      sexForEquations: "MALE",
    });
    expect(bmr.kind).toBe("single");
    if (bmr.kind === "single") {
      expect(bmr.value).toBe(1585);
    }

    const tdeeSedentary = calcTdee(bmr, "SEDENTARY");
    expect(tdeeSedentary.kind).toBe("single");
    if (tdeeSedentary.kind === "single") {
      expect(tdeeSedentary.value).toBe(1902);
    }

    const tdeeLight = calcTdee(bmr, "LIGHT");
    expect(tdeeLight.kind).toBe("single");
    if (tdeeLight.kind === "single") {
      expect(tdeeLight.value).toBe(2179);
    }
  });

  it("gates BMI categories for under-20 and suppresses energy targets for under-18", () => {
    const bmi17 = calcBmi(55, 170);
    const under18Bmi = bmiCategory(bmi17, 17);
    expect(under18Bmi.category).toBeNull();
    expect(under18Bmi.limitationNote).toContain("20 and over");

    const age19Bmi = bmiCategory(bmi17, 19);
    expect(age19Bmi.category).toBeNull();

    const bmr = calcBmr({ weightKg: 55, heightCm: 170, ageYears: 17, sexForEquations: "MALE" });
    const tdee = calcTdee(bmr, "MODERATE");
    const energy = suggestEnergyTarget({
      tdee,
      goalDirection: "MAINTAIN",
      ageYears: 17,
      bmi: bmi17,
      specialisedNeedsFlag: false,
    });
    expect(energy.suppressed).toBe(true);
    if (energy.suppressed) {
      expect(energy.reason).toBe("UNDER_18");
    }

    const starting = suggestStartingTargets({
      weightKg: 55,
      ageYears: 17,
      specialisedNeedsFlag: false,
      energyTarget: energy,
    });
    expect(starting.suppressed).toBe(false);
    expect(starting.targets.find((t) => t.key === "KCAL")).toBeUndefined();
  });

  it("returns a range when sexForEquations is missing rather than guessing", () => {
    const bmr = calcBmr({
      weightKg: 65,
      heightCm: 170,
      ageYears: 24,
      sexForEquations: null,
    });
    expect(bmr.kind).toBe("range");
    if (bmr.kind === "range") {
      expect(bmr.min).toBeLessThan(bmr.max);
      expect(bmr.label).toContain("range");
    }

    const tdee = calcTdee(bmr, "MODERATE");
    expect(tdee.kind).toBe("range");
  });

  it("blocks LOSE target when BMI is below 18.5 and offers MAINTAIN or GAIN", () => {
    const bmr = calcBmr({ weightKg: 56, heightCm: 180, ageYears: 21, sexForEquations: "MALE" });
    const tdee = calcTdee(bmr, "SEDENTARY");
    const energy = suggestEnergyTarget({
      tdee,
      goalDirection: "LOSE",
      ageYears: 21,
      bmi: 17.28,
      specialisedNeedsFlag: false,
    });

    expect(energy.suppressed).toBe(true);
    if (energy.suppressed) {
      expect(energy.reason).toBe("UNDERWEIGHT_LOSE_BLOCKED");
      expect(energy.allowedAlternatives).toEqual(["MAINTAIN", "GAIN"]);
    }
  });

  it("generates no automatic dietary or energy targets when specialisedNeedsFlag is true", () => {
    const bmr = calcBmr({ weightKg: 62, heightCm: 165, ageYears: 28, sexForEquations: "FEMALE" });
    const tdee = calcTdee(bmr, "LIGHT");
    const energy = suggestEnergyTarget({
      tdee,
      goalDirection: "MAINTAIN",
      ageYears: 28,
      bmi: 22.77,
      specialisedNeedsFlag: true,
    });

    expect(energy.suppressed).toBe(true);
    if (energy.suppressed) {
      expect(energy.reason).toBe("SPECIALISED_NEEDS");
    }

    const starting = suggestStartingTargets({
      weightKg: 62,
      ageYears: 28,
      specialisedNeedsFlag: true,
      energyTarget: energy,
    });
    expect(starting.suppressed).toBe(true);
    expect(starting.targets).toEqual([]);
    expect(starting.message).toContain("manually");
  });

  it("labels every generated target with origin and isEstimate", () => {
    const bmr = calcBmr({ weightKg: 56, heightCm: 180, ageYears: 21, sexForEquations: "MALE" });
    const tdee = calcTdee(bmr, "LIGHT");
    const energy = suggestEnergyTarget({
      tdee,
      goalDirection: "GAIN",
      ageYears: 21,
      bmi: 17.28,
      specialisedNeedsFlag: false,
    });
    expect(energy.suppressed).toBe(false);
    if (!energy.suppressed && energy.kind === "single") {
      expect(energy.value).toBe(2179 + 300);
      expect(energy.weeklyChangeCapKg).toBe(0.5);
    }

    const starting = suggestStartingTargets({
      weightKg: 56,
      ageYears: 21,
      specialisedNeedsFlag: false,
      energyTarget: energy,
    });
    expect(starting.targets.length).toBeGreaterThanOrEqual(7);
    for (const target of starting.targets) {
      expect(target.isEstimate).toBe(true);
      expect(["CALCULATED", "STANDARD_REFERENCE"]).toContain(target.origin);
    }
  });

  it("scales protein and hydration realistically for active gym lifters vs sedentary adults", () => {
    const bmr = calcBmr({ weightKg: 70, heightCm: 175, ageYears: 24, sexForEquations: "MALE" });

    // Sedentary maintenance keeps ICMR-NIN 2024 baseline 0.83 g/kg
    const sedEnergy = suggestEnergyTarget({
      tdee: calcTdee(bmr, "SEDENTARY"),
      goalDirection: "MAINTAIN",
      ageYears: 24,
      bmi: calcBmi(70, 175),
      specialisedNeedsFlag: false,
    });
    const sedTargets = suggestStartingTargets({
      weightKg: 70,
      heightCm: 175,
      ageYears: 24,
      activityLevel: "SEDENTARY",
      goalDirection: "MAINTAIN",
      specialisedNeedsFlag: false,
      energyTarget: sedEnergy,
    });
    expect(sedTargets.targets.find((t) => t.key === "PROTEIN_G")?.value).toBe(Math.round(70 * 0.83));
    expect(sedTargets.targets.find((t) => t.key === "WATER_ML")?.value).toBe(2000);

    // Very active gym lifter gaining muscle gets 1.6 g/kg (112 g) and 3,000 ml water
    const gymGainEnergy = suggestEnergyTarget({
      tdee: calcTdee(bmr, "VERY"),
      goalDirection: "GAIN",
      ageYears: 24,
      bmi: calcBmi(70, 175),
      specialisedNeedsFlag: false,
    });
    const gymGainTargets = suggestStartingTargets({
      weightKg: 70,
      heightCm: 175,
      ageYears: 24,
      activityLevel: "VERY",
      goalDirection: "GAIN",
      goals: ["BUILD_MUSCLE"],
      specialisedNeedsFlag: false,
      energyTarget: gymGainEnergy,
    });
    expect(gymGainTargets.targets.find((t) => t.key === "PROTEIN_G")?.value).toBe(112);
    expect(gymGainTargets.targets.find((t) => t.key === "WATER_ML")?.value).toBe(3000);

    // Extremely active cutting athlete gets 1.8 g/kg (126 g)
    const cutEnergy = suggestEnergyTarget({
      tdee: calcTdee(bmr, "EXTREME"),
      goalDirection: "LOSE",
      ageYears: 24,
      bmi: calcBmi(70, 175),
      specialisedNeedsFlag: false,
    });
    const cutTargets = suggestStartingTargets({
      weightKg: 70,
      heightCm: 175,
      ageYears: 24,
      activityLevel: "EXTREME",
      goalDirection: "LOSE",
      specialisedNeedsFlag: false,
      energyTarget: cutEnergy,
    });
    expect(cutTargets.targets.find((t) => t.key === "PROTEIN_G")?.value).toBe(126);

    // High BMI (>= 30) uses conservative adjusted reference weight instead of raw body weight
    const highBmi = calcBmi(110, 170);
    expect(highBmi).toBeGreaterThanOrEqual(30);
    const highBmiTargets = suggestStartingTargets({
      weightKg: 110,
      heightCm: 170,
      bmi: highBmi,
      ageYears: 30,
      activityLevel: "MODERATE",
      goalDirection: "LOSE",
      specialisedNeedsFlag: false,
      energyTarget: cutEnergy,
    });
    const highBmiProtein = highBmiTargets.targets.find((t) => t.key === "PROTEIN_G");
    expect(highBmiProtein?.value).toBeLessThan(Math.round(110 * 1.4));
    expect(highBmiProtein?.note).toContain("adjusted reference weight");
  });
});

