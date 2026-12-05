import { getLocalDateString } from "./habits.js";

export type SexForEquations = "MALE" | "FEMALE";
export type ActivityLevel = "SEDENTARY" | "LIGHT" | "MODERATE" | "VERY" | "EXTREME";
export type GoalDirection = "GAIN" | "MAINTAIN" | "LOSE";
export type TargetOrigin = "CALCULATED" | "STANDARD_REFERENCE" | "USER_SET" | "AI_SUGGESTED";
export type TargetKey =
  | "KCAL"
  | "PROTEIN_G"
  | "FIBRE_G"
  | "WATER_ML"
  | "FRUIT_SERVINGS"
  | "VEG_G"
  | "DAIRY_ML"
  | "WEIGHT_KG"
  | "SLEEP_DURATION_MIN";

export type BmiCategory = "UNDERWEIGHT" | "NORMAL" | "OVERWEIGHT" | "OBESE";

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  SEDENTARY: 1.2,
  LIGHT: 1.375,
  MODERATE: 1.55,
  VERY: 1.725,
  EXTREME: 1.9,
};

export const ICMR_NIN_2024_URL =
  "https://www.nin.res.in/dietaryguidelines/pdfjs/locale/DGI07052024P.pdf";

export interface BmiAssessment {
  bmi: number;
  category: BmiCategory | null;
  label: string | null;
  isEstimate: true;
  origin: "CALCULATED";
  limitationNote: string | null;
  asianThresholdNote: string | null;
}

export type BmrEstimate =
  | {
      kind: "single";
      value: number;
      unit: "kcal/day";
      origin: "CALCULATED";
      isEstimate: true;
      label: string;
    }
  | {
      kind: "range";
      min: number;
      max: number;
      unit: "kcal/day";
      origin: "CALCULATED";
      isEstimate: true;
      label: string;
    };

export type TdeeEstimate =
  | {
      kind: "single";
      value: number;
      multiplier: number;
      activityLevel: ActivityLevel;
      unit: "kcal/day";
      origin: "CALCULATED";
      isEstimate: true;
      label: string;
    }
  | {
      kind: "range";
      min: number;
      max: number;
      multiplier: number;
      activityLevel: ActivityLevel;
      unit: "kcal/day";
      origin: "CALCULATED";
      isEstimate: true;
      label: string;
    };

export type EnergyTargetSuggestion =
  | {
      suppressed: true;
      reason: "SPECIALISED_NEEDS" | "UNDER_18" | "UNDERWEIGHT_LOSE_BLOCKED";
      message: string;
      allowedAlternatives?: ("MAINTAIN" | "GAIN")[];
    }
  | {
      suppressed: false;
      kind: "single";
      value: number;
      adjustmentKcal: number;
      weeklyChangeCapKg: 0.5;
      unit: "kcal/day";
      origin: "CALCULATED";
      isEstimate: true;
      label: string;
      note: string;
    }
  | {
      suppressed: false;
      kind: "range";
      min: number;
      max: number;
      adjustmentKcal: number;
      weeklyChangeCapKg: 0.5;
      unit: "kcal/day";
      origin: "CALCULATED";
      isEstimate: true;
      label: string;
      note: string;
    };

export interface StartingTargetItem {
  key: TargetKey;
  value: number;
  unit: string;
  origin: TargetOrigin;
  isEstimate: true;
  label: string;
  note: string;
  sourceUrl?: string;
}

export interface StartingTargetsResult {
  suppressed: boolean;
  message: string | null;
  targets: StartingTargetItem[];
}

/**
 * Computes completed age in years using UTC calendar dates (or optional user timezone
 * for the reference date) so DATE columns are evaluated consistently.
 */
export function calcAge(
  dateOfBirth: Date,
  referenceDate: Date = new Date(),
  timeZone?: string
): number {
  let refYear: number;
  let refMonth: number;
  let refDay: number;

  if (timeZone) {
    const localStr = getLocalDateString(referenceDate, timeZone);
    refYear = Number(localStr.slice(0, 4));
    refMonth = Number(localStr.slice(5, 7)) - 1;
    refDay = Number(localStr.slice(8, 10));
  } else {
    refYear = referenceDate.getUTCFullYear();
    refMonth = referenceDate.getUTCMonth();
    refDay = referenceDate.getUTCDate();
  }

  let age = refYear - dateOfBirth.getUTCFullYear();
  const monthDiff = refMonth - dateOfBirth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && refDay < dateOfBirth.getUTCDate())) {
    age -= 1;
  }
  return age;
}

/**
 * Calculates Body Mass Index (kg / m^2) rounded to 2 decimal places.
 */
export function calcBmi(weightKg: number, heightCm: number): number {
  if (weightKg <= 0 || heightCm <= 0) {
    throw new Error("weightKg and heightCm must be positive numbers");
  }
  const heightM = heightCm / 100;
  return Number((weightKg / (heightM * heightM)).toFixed(2));
}

/**
 * Classifies BMI using WHO adult categories for ages 20+ only.
 * Ages under 20 receive category = null with an explicit limitation note.
 */
export function bmiCategory(bmi: number, ageYears: number): BmiAssessment {
  if (ageYears < 20) {
    return {
      bmi,
      category: null,
      label: null,
      isEstimate: true,
      origin: "CALCULATED",
      limitationNote:
        "WHO adult BMI categories apply to ages 20 and over only. Under age 20, BMI varies with age and sex and is not classified here.",
      asianThresholdNote: null,
    };
  }

  let category: BmiCategory;
  let label: string;
  if (bmi < 18.5) {
    category = "UNDERWEIGHT";
    label = "Underweight";
  } else if (bmi < 25) {
    category = "NORMAL";
    label = "Normal weight";
  } else if (bmi < 30) {
    category = "OVERWEIGHT";
    label = "Overweight";
  } else {
    category = "OBESE";
    label = "Obesity";
  }

  return {
    bmi,
    category,
    label,
    isEstimate: true,
    origin: "CALCULATED",
    limitationNote: null,
    asianThresholdNote:
      "Note: Some Asian-population guidance (WHO Asia-Pacific) uses lower overweight (23.0) and obesity (25.0) thresholds.",
  };
}

function mifflinStJeor(
  weightKg: number,
  heightCm: number,
  ageYears: number,
  sex: SexForEquations
): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  return Math.round(sex === "MALE" ? base + 5 : base - 161);
}

/**
 * Estimates Basal Metabolic Rate (BMR) using the Mifflin-St Jeor equation.
 * If `sexForEquations` is omitted, returns both female and male values as a range
 * rather than guessing.
 */
export function calcBmr(input: {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  sexForEquations?: SexForEquations | null;
}): BmrEstimate {
  const { weightKg, heightCm, ageYears, sexForEquations } = input;
  if (weightKg <= 0 || heightCm <= 0 || ageYears < 0) {
    throw new Error("Invalid anthropometrics for BMR calculation");
  }

  if (sexForEquations === "MALE" || sexForEquations === "FEMALE") {
    return {
      kind: "single",
      value: mifflinStJeor(weightKg, heightCm, ageYears, sexForEquations),
      unit: "kcal/day",
      origin: "CALCULATED",
      isEstimate: true,
      label: `Estimated BMR (Mifflin-St Jeor, ${sexForEquations.toLowerCase()} equation)`,
    };
  }

  const femaleBmr = mifflinStJeor(weightKg, heightCm, ageYears, "FEMALE");
  const maleBmr = mifflinStJeor(weightKg, heightCm, ageYears, "MALE");
  return {
    kind: "range",
    min: Math.min(femaleBmr, maleBmr),
    max: Math.max(femaleBmr, maleBmr),
    unit: "kcal/day",
    origin: "CALCULATED",
    isEstimate: true,
    label:
      "Estimated BMR range (Mifflin-St Jeor female–male equations; sex for equations not provided)",
  };
}

/**
 * Estimates Total Daily Energy Expenditure (TDEE) from BMR and activity level.
 */
export function calcTdee(bmr: BmrEstimate, activityLevel: ActivityLevel): TdeeEstimate {
  const multiplier = ACTIVITY_MULTIPLIERS[activityLevel];

  if (bmr.kind === "single") {
    return {
      kind: "single",
      value: Math.round(bmr.value * multiplier),
      multiplier,
      activityLevel,
      unit: "kcal/day",
      origin: "CALCULATED",
      isEstimate: true,
      label: `Estimated TDEE (${activityLevel.toLowerCase()} × ${multiplier})`,
    };
  }

  return {
    kind: "range",
    min: Math.round(bmr.min * multiplier),
    max: Math.round(bmr.max * multiplier),
    multiplier,
    activityLevel,
    unit: "kcal/day",
    origin: "CALCULATED",
    isEstimate: true,
    label: `Estimated TDEE range (${activityLevel.toLowerCase()} × ${multiplier}; sex for equations not provided)`,
  };
}

/**
 * Suggests a conservative daily energy target, capped at ~0.5 kg/week (~500 kcal/day max).
 * Enforces safety rules for specialised needs, under-18 users, and underweight + LOSE.
 */
export function suggestEnergyTarget(input: {
  tdee: TdeeEstimate;
  goalDirection: GoalDirection;
  ageYears: number;
  bmi: number | null;
  specialisedNeedsFlag: boolean;
}): EnergyTargetSuggestion {
  const { tdee, goalDirection, ageYears, bmi, specialisedNeedsFlag } = input;

  if (specialisedNeedsFlag) {
    return {
      suppressed: true,
      reason: "SPECIALISED_NEEDS",
      message:
        "Because you indicated specialised medical, pregnancy, or advised dietary needs, automatic targets are not generated. Please follow your clinician or dietitian's guidance and set targets manually.",
    };
  }

  if (ageYears < 18) {
    return {
      suppressed: true,
      reason: "UNDER_18",
      message:
        "Automatic energy targets are not generated for ages under 18. Focus on regular, balanced meals and consult a paediatrician or registered dietitian for individualised guidance.",
    };
  }

  if (bmi !== null && bmi < 18.5 && goalDirection === "LOSE") {
    return {
      suppressed: true,
      reason: "UNDERWEIGHT_LOSE_BLOCKED",
      message:
        "Your current BMI is below 18.5 (underweight), so a calorie deficit target is not recommended. You can choose Maintain or Gain instead, or speak with a healthcare professional.",
      allowedAlternatives: ["MAINTAIN", "GAIN"],
    };
  }

  const adjustmentKcal =
    goalDirection === "GAIN" ? 300 : goalDirection === "LOSE" ? -400 : 0;

  const applyAdjustment = (base: number) =>
    goalDirection === "LOSE" ? Math.max(1200, base + adjustmentKcal) : base + adjustmentKcal;

  const paceNote =
    goalDirection === "GAIN"
      ? "Estimated conservative surplus (+300 kcal/day, < 0.5 kg/week pace); not a medical prescription."
      : goalDirection === "LOSE"
        ? "Estimated conservative deficit (-400 kcal/day, < 0.5 kg/week pace, 1200 kcal floor); not a medical prescription."
        : "Estimated maintenance energy (TDEE); not a medical prescription.";

  if (tdee.kind === "single") {
    return {
      suppressed: false,
      kind: "single",
      value: applyAdjustment(tdee.value),
      adjustmentKcal,
      weeklyChangeCapKg: 0.5,
      unit: "kcal/day",
      origin: "CALCULATED",
      isEstimate: true,
      label: `Estimated daily energy target (${goalDirection.toLowerCase()})`,
      note: paceNote,
    };
  }

  return {
    suppressed: false,
    kind: "range",
    min: applyAdjustment(tdee.min),
    max: applyAdjustment(tdee.max),
    adjustmentKcal,
    weeklyChangeCapKg: 0.5,
    unit: "kcal/day",
    origin: "CALCULATED",
    isEstimate: true,
    label: `Estimated daily energy target range (${goalDirection.toLowerCase()})`,
    note: `${paceNote} Range reflects omitted sex for equations.`,
  };
}

const ACSM_ISSN_REF_URL =
  "https://jissn.biomedcentral.com/articles/10.1186/s12970-017-0177-8";

export type ProteinGoalTag =
  | "BUILD_MUSCLE"
  | "IMPROVE_ENERGY"
  | "BETTER_DIGESTION"
  | "CONSISTENT_ROUTINE"
  | "WEIGHT_MANAGEMENT"
  | "HYDRATION"
  | "FITNESS_STRENGTH";

export interface ProteinRateResult {
  gramsPerKg: number;
  rangeMinGPerKg: number;
  rangeMaxGPerKg: number;
  citationLabel: string;
  sourceUrl: string;
}

/**
 * Computes an evidence-based daily protein rate (g/kg/day) based on activity level,
 * weight direction, strength/muscle goals, and age.
 *
 * - Sedentary adults: ICMR-NIN 2024 baseline RDA (0.83 g/kg/day)
 * - Active & resistance-training adults: ACSM/AND/DC (2016) & ISSN (2017) sports
 *   nutrition position stands (1.2–2.0 g/kg/day; automatic starting estimates stay
 *   within 0.83–1.8 g/kg/day and can always be adjusted by the user).
 * - Under-18 users: conservative 0.83–1.0 g/kg/day with clinician orientation note.
 */
export function calcProteinTargetRate(input: {
  activityLevel?: ActivityLevel;
  goalDirection?: GoalDirection;
  goals?: ReadonlyArray<ProteinGoalTag | string>;
  ageYears: number;
}): ProteinRateResult {
  const {
    activityLevel = "SEDENTARY",
    goalDirection = "MAINTAIN",
    goals = [],
    ageYears,
  } = input;

  if (ageYears < 18) {
    const isActiveYouth =
      activityLevel === "MODERATE" || activityLevel === "VERY" || activityLevel === "EXTREME";
    return {
      gramsPerKg: isActiveYouth ? 1.0 : 0.83,
      rangeMinGPerKg: 0.83,
      rangeMaxGPerKg: 1.0,
      citationLabel: "ICMR-NIN 2024 conservative reference",
      sourceUrl: ICMR_NIN_2024_URL,
    };
  }

  const strengthFocus =
    goals.includes("BUILD_MUSCLE") || goals.includes("FITNESS_STRENGTH");

  let rate: number;
  let rangeMin: number;
  let rangeMax: number;

  switch (activityLevel) {
    case "SEDENTARY":
      rate = goalDirection === "MAINTAIN" ? 0.83 : 1.0;
      rangeMin = 0.83;
      rangeMax = 1.1;
      break;
    case "LIGHT":
      rate = goalDirection === "MAINTAIN" ? 1.0 : 1.2;
      rangeMin = 1.0;
      rangeMax = 1.4;
      break;
    case "MODERATE":
      rate = goalDirection === "MAINTAIN" ? 1.2 : 1.4;
      rangeMin = 1.2;
      rangeMax = 1.6;
      break;
    case "VERY":
      rate = goalDirection === "LOSE" ? 1.7 : goalDirection === "GAIN" ? 1.6 : 1.5;
      rangeMin = 1.4;
      rangeMax = 2.0;
      break;
    case "EXTREME":
      rate = goalDirection === "MAINTAIN" ? 1.6 : 1.8;
      rangeMin = 1.6;
      rangeMax = 2.0;
      break;
  }

  if (strengthFocus && (activityLevel === "LIGHT" || activityLevel === "MODERATE")) {
    rate = Math.min(1.6, Number((rate + 0.2).toFixed(2)));
  } else if (strengthFocus && activityLevel === "SEDENTARY") {
    rate = Math.max(rate, 1.0);
  }

  const usesSportsStand = rate > 1.0;
  return {
    gramsPerKg: rate,
    rangeMinGPerKg: rangeMin,
    rangeMaxGPerKg: rangeMax,
    citationLabel: usesSportsStand
      ? "ICMR-NIN 2024 baseline + ACSM/ISSN active adult range"
      : "ICMR-NIN 2024 adult reference",
    sourceUrl: usesSportsStand ? ACSM_ISSN_REF_URL : ICMR_NIN_2024_URL,
  };
}

/**
 * Generates starting daily targets from ICMR-NIN Dietary Guidelines for Indians (2024),
 * ACSM/ISSN activity-adjusted protein guidance, and the calculated energy target.
 * Returns no automatic targets if specialisedNeedsFlag is true.
 */
export function suggestStartingTargets(input: {
  weightKg: number;
  ageYears: number;
  specialisedNeedsFlag: boolean;
  energyTarget: EnergyTargetSuggestion;
  activityLevel?: ActivityLevel;
  goalDirection?: GoalDirection;
  goals?: ReadonlyArray<ProteinGoalTag | string>;
  heightCm?: number;
  bmi?: number;
}): StartingTargetsResult {
  const {
    weightKg,
    ageYears,
    specialisedNeedsFlag,
    energyTarget,
    activityLevel = "SEDENTARY",
    goalDirection = "MAINTAIN",
    goals = [],
    heightCm,
    bmi,
  } = input;

  if (specialisedNeedsFlag) {
    return {
      suppressed: true,
      message:
        "Because you indicated specialised medical, pregnancy, or advised dietary needs, automatic dietary targets are not generated. You can set your own targets manually.",
      targets: [],
    };
  }

  const targets: StartingTargetItem[] = [];
  const ageGuidanceSuffix =
    ageYears < 18
      ? " (Adult reference guideline shown for general orientation only; consult a clinician for under-18 needs.)"
      : "";

  let resolvedKcalValue: number | null = null;
  if (!energyTarget.suppressed) {
    resolvedKcalValue =
      energyTarget.kind === "single"
        ? energyTarget.value
        : Math.round((energyTarget.min + energyTarget.max) / 2);
    const rangeSuffix =
      energyTarget.kind === "range"
        ? ` Range estimate: ${energyTarget.min}–${energyTarget.max} kcal/day (midpoint stored).`
        : "";
    targets.push({
      key: "KCAL",
      value: resolvedKcalValue,
      unit: "kcal",
      origin: "CALCULATED",
      isEstimate: true,
      label: energyTarget.label,
      note: `${energyTarget.note}${rangeSuffix}`,
    });
  }

  // Activity- & goal-aware protein calculation with conservative high-BMI adjustment
  const proteinRate = calcProteinTargetRate({
    activityLevel,
    goalDirection,
    goals,
    ageYears,
  });

  const computedBmi = bmi ?? (heightCm ? calcBmi(weightKg, heightCm) : null);
  let effectiveProteinWeightKg = weightKg;
  let adjustedWeightNote = "";
  if (computedBmi != null && computedBmi >= 30 && heightCm && heightCm > 0) {
    const heightM = heightCm / 100;
    const refWeightAtBmi25 = 25 * heightM * heightM;
    effectiveProteinWeightKg = Math.round((refWeightAtBmi25 + 0.25 * (weightKg - refWeightAtBmi25)) * 10) / 10;
    adjustedWeightNote = ` (using adjusted reference weight ${effectiveProteinWeightKg} kg for BMI ≥ 30)`;
  }

  const proteinValueG = Math.round(effectiveProteinWeightKg * proteinRate.gramsPerKg);
  const proteinMinG = Math.round(effectiveProteinWeightKg * proteinRate.rangeMinGPerKg);
  const proteinMaxG = Math.round(effectiveProteinWeightKg * proteinRate.rangeMaxGPerKg);
  const proteinNote =
    `Estimated at ${proteinRate.gramsPerKg} g/kg/day × ${effectiveProteinWeightKg} kg${adjustedWeightNote} ` +
    `(${proteinRate.citationLabel}; typical range ${proteinMinG}–${proteinMaxG} g/day).${ageGuidanceSuffix}`;

  // Activity-aware hydration (ICMR-NIN 2024: 8–12 glasses depending on climate & activity)
  const waterMl =
    activityLevel === "VERY" || activityLevel === "EXTREME"
      ? 3000
      : activityLevel === "MODERATE"
        ? 2500
        : 2000;
  const waterGlasses = Math.round(waterMl / 250);

  // Energy-aware fibre (ICMR-NIN 2024: 25–30 g/day)
  const fibreG = resolvedKcalValue != null && resolvedKcalValue >= 2400 ? 30 : 25;

  targets.push(
    {
      key: "PROTEIN_G",
      value: proteinValueG,
      unit: "g",
      origin: "CALCULATED",
      isEstimate: true,
      label: "Estimated daily protein target",
      note: proteinNote,
      sourceUrl: proteinRate.sourceUrl,
    },
    {
      key: "FIBRE_G",
      value: fibreG,
      unit: "g",
      origin: "STANDARD_REFERENCE",
      isEstimate: true,
      label: "Estimated daily dietary fibre target",
      note: `ICMR-NIN 2024 reference recommends 25–30 g/day dietary fibre (${fibreG} g starting estimate).${ageGuidanceSuffix}`,
      sourceUrl: ICMR_NIN_2024_URL,
    },
    {
      key: "WATER_ML",
      value: waterMl,
      unit: "ml",
      origin: "STANDARD_REFERENCE",
      isEstimate: true,
      label: "Estimated daily water target",
      note: `Activity-adjusted starting estimate (${waterMl.toLocaleString("en-IN")} ml ≈ ${waterGlasses} × 250 ml glasses/day; ICMR-NIN 2024 advises 8–12 glasses/day depending on climate and activity).${ageGuidanceSuffix}`,
      sourceUrl: ICMR_NIN_2024_URL,
    },
    {
      key: "FRUIT_SERVINGS",
      value: 1,
      unit: "servings",
      origin: "STANDARD_REFERENCE",
      isEstimate: true,
      label: "Estimated daily fruit target",
      note: `ICMR-NIN 2024 recommends 100 g/day of fresh fruits (1 standard 100 g serving).${ageGuidanceSuffix}`,
      sourceUrl: ICMR_NIN_2024_URL,
    },
    {
      key: "VEG_G",
      value: 400,
      unit: "g",
      origin: "STANDARD_REFERENCE",
      isEstimate: true,
      label: "Estimated daily vegetables target",
      note: `ICMR-NIN 2024 recommends 400 g/day vegetables (100 g green leafy, 250 g other vegetables, 50 g roots/tubers).${ageGuidanceSuffix}`,
      sourceUrl: ICMR_NIN_2024_URL,
    },
    {
      key: "DAIRY_ML",
      value: 300,
      unit: "ml",
      origin: "STANDARD_REFERENCE",
      isEstimate: true,
      label: "Estimated daily dairy target",
      note: `ICMR-NIN 2024 My Plate for the Day recommends 300 ml/day milk or curd (optional/adaptable for vegan or lactose-intolerant diets).${ageGuidanceSuffix}`,
      sourceUrl: ICMR_NIN_2024_URL,
    }
  );

  return {
    suppressed: false,
    message: energyTarget.suppressed ? energyTarget.message : null,
    targets,
  };
}
