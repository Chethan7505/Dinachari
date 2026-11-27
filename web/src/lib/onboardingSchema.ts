import { z } from "zod";

export const sexForEquationsEnum = z.enum(["MALE", "FEMALE"]);
export const activityLevelEnum = z.enum(["SEDENTARY", "LIGHT", "MODERATE", "VERY", "EXTREME"]);
export const goalDirectionEnum = z.enum(["GAIN", "MAINTAIN", "LOSE"]);
export const goalTagEnum = z.enum([
  "BUILD_MUSCLE",
  "IMPROVE_ENERGY",
  "BETTER_DIGESTION",
  "CONSISTENT_ROUTINE",
  "WEIGHT_MANAGEMENT",
  "HYDRATION",
  "FITNESS_STRENGTH",
]);
export const dietTypeEnum = z.enum([
  "VEGETARIAN",
  "EGGETARIAN",
  "NON_VEGETARIAN",
  "VEGAN",
  "OTHER",
]);

export type SexForEquations = z.infer<typeof sexForEquationsEnum>;
export type ActivityLevel = z.infer<typeof activityLevelEnum>;
export type GoalDirection = z.infer<typeof goalDirectionEnum>;
export type GoalTag = z.infer<typeof goalTagEnum>;
export type DietType = z.infer<typeof dietTypeEnum>;

/**
 * Converts feet and inches to centimetres rounded to 1 decimal place.
 */
export function feetInchesToCm(feet: number, inches: number): number {
  const totalInches = feet * 12 + inches;
  return Math.round(totalInches * 2.54 * 10) / 10;
}

/**
 * Converts centimetres to whole feet and inches (0-11).
 */
export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = Math.round(cm / 2.54);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return { feet, inches };
}

function isValidCalendarDate(isoDate: string): boolean {
  const parsed = new Date(`${isoDate}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === isoDate;
}

function calcAgeYearsUtc(isoDate: string, now: Date = new Date()): number {
  const dob = new Date(`${isoDate}T00:00:00.000Z`);
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age;
}

export const step1AboutSchema = z.object({
  displayName: z
    .string()
    .trim()
    .min(1, "Please enter your name")
    .max(80, "Name must be 80 characters or fewer"),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Please enter a valid date of birth")
    .refine(isValidCalendarDate, "Please enter a valid calendar date")
    .refine((d) => {
      const age = calcAgeYearsUtc(d);
      return age >= 5 && age <= 120;
    }, "Age must be between 5 and 120 years"),
  genderIdentity: z
    .string()
    .trim()
    .max(80, "Keep gender identity under 80 characters")
    .nullable()
    .optional(),
  sexForEquations: sexForEquationsEnum.nullable().optional(),
});

export const step2BodySchema = z.object({
  heightCm: z
    .number({ invalid_type_error: "Please enter your height" })
    .min(80, "Height must be at least 80 cm")
    .max(250, "Height must be at most 250 cm"),
  weightKg: z
    .number({ invalid_type_error: "Please enter your current weight" })
    .min(20, "Weight must be at least 20 kg")
    .max(300, "Weight must be at most 300 kg"),
  targetWeightKg: z
    .number({ invalid_type_error: "Enter a valid target weight" })
    .min(20, "Target weight must be at least 20 kg")
    .max(300, "Target weight must be at most 300 kg")
    .nullable()
    .optional(),
  waistCm: z
    .number({ invalid_type_error: "Enter a valid waist measurement" })
    .min(40, "Waist must be at least 40 cm")
    .max(200, "Waist must be at most 200 cm")
    .nullable()
    .optional(),
});

export const step3ActivityGoalSchema = z.object({
  activityLevel: activityLevelEnum,
  goalDirection: goalDirectionEnum,
  goals: z.array(goalTagEnum).max(7).default([]),
});

export const step4FoodSchema = z.object({
  dietType: dietTypeEnum,
  allergies: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  foodsAvoided: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  specialisedNeedsFlag: z.boolean().default(false),
});

export const step5SituationSchema = z.object({
  monthlyFoodBudgetInr: z
    .number({ invalid_type_error: "Enter a whole number in INR" })
    .int("Enter a whole number in INR")
    .min(0, "Budget cannot be negative")
    .max(1_000_000, "Budget must be at most 1,000,000 INR")
    .nullable()
    .optional(),
  livesInHostelOrPg: z.boolean().nullable().optional(),
  hasFridge: z.boolean().nullable().optional(),
  hasKettleOrCooking: z.boolean().nullable().optional(),
});

export const targetEditValueSchema = z
  .number({ invalid_type_error: "Enter a valid number" })
  .positive("Target must be greater than 0")
  .max(20000, "Target must be 20,000 or less");

export function parseCommaSeparatedTags(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
