import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import { getLocalDateString, parseDateStringToUtcDate } from "../domain/habits.js";
import {
  bmiCategory,
  calcAge,
  calcBmi,
  calcBmr,
  calcTdee,
  suggestEnergyTarget,
  suggestStartingTargets,
} from "../domain/nutrition.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";
import { ensureDefaultHabits } from "./dashboard.js";
import { PROFILE_SELECT } from "./profile.js";

const onboardingBodySchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "dateOfBirth must be YYYY-MM-DD"),
  timezone: z.string().trim().min(1).max(64).default("Asia/Kolkata"),
  country: z.string().trim().min(2).max(2).default("IN"),
  genderIdentity: z.string().trim().min(1).max(80).nullable().optional(),
  sexForEquations: z.enum(["MALE", "FEMALE"]).nullable().optional(),
  heightCm: z.number().min(80).max(250),
  weightKg: z.number().min(20).max(300),
  waistCm: z.number().min(40).max(200).nullable().optional(),
  activityLevel: z.enum(["SEDENTARY", "LIGHT", "MODERATE", "VERY", "EXTREME"]),
  goalDirection: z.enum(["GAIN", "MAINTAIN", "LOSE"]),
  goals: z
    .array(
      z.enum([
        "BUILD_MUSCLE",
        "IMPROVE_ENERGY",
        "BETTER_DIGESTION",
        "CONSISTENT_ROUTINE",
        "WEIGHT_MANAGEMENT",
        "HYDRATION",
        "FITNESS_STRENGTH",
      ])
    )
    .max(7)
    .default([]),
  dietType: z.enum([
    "VEGETARIAN",
    "EGGETARIAN",
    "NON_VEGETARIAN",
    "VEGAN",
    "OTHER",
  ]),
  allergies: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  foodsAvoided: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
  monthlyFoodBudgetInr: z.number().int().min(0).max(1_000_000).nullable().optional(),
  livesInHostelOrPg: z.boolean().nullable().optional(),
  hasFridge: z.boolean().nullable().optional(),
  hasKettleOrCooking: z.boolean().nullable().optional(),
  specialisedNeedsFlag: z.boolean().default(false),
});

function parseUtcDateOnly(isoDate: string): Date {
  const parsed = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== isoDate) {
    throw new AppError(400, "INVALID_DATE_OF_BIRTH", "Invalid calendar date for dateOfBirth");
  }
  return parsed;
}

export function createOnboardingRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  /**
   * Stateless public estimate calculator for Guest Mode.
   * Performs pure domain math only — never reads or writes database rows.
   */
  router.post("/public/estimate-targets", (req, res, next) => {
    try {
      const parsed = onboardingBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid estimate payload", {
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        });
      }

      const data = parsed.data;
      const dob = parseUtcDateOnly(data.dateOfBirth);
      const now = new Date();
      const ageYears = calcAge(dob, now, data.timezone);
      if (ageYears < 5 || ageYears > 120) {
        throw new AppError(
          400,
          "INVALID_DATE_OF_BIRTH",
          "dateOfBirth must correspond to an age between 5 and 120 years"
        );
      }

      const bmi = calcBmi(data.weightKg, data.heightCm);
      const bmiAssessment = bmiCategory(bmi, ageYears);
      const bmr = calcBmr({
        weightKg: data.weightKg,
        heightCm: data.heightCm,
        ageYears,
        sexForEquations: data.sexForEquations ?? null,
      });
      const tdee = calcTdee(bmr, data.activityLevel);
      const energyTarget = suggestEnergyTarget({
        tdee,
        goalDirection: data.goalDirection,
        ageYears,
        bmi,
        specialisedNeedsFlag: data.specialisedNeedsFlag,
      });
      const startingTargets = suggestStartingTargets({
        weightKg: data.weightKg,
        ageYears,
        specialisedNeedsFlag: data.specialisedNeedsFlag,
        energyTarget,
        activityLevel: data.activityLevel,
        goalDirection: data.goalDirection,
        goals: data.goals,
        heightCm: data.heightCm,
        bmi,
      });

      res.status(200).json({
        guestPreview: true,
        assessment: {
          ageYears,
          bmi: bmiAssessment,
          bmr,
          tdee,
          energyTarget,
        },
        startingTargets,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/onboarding", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsed = onboardingBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid onboarding payload", {
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        });
      }

      const data = parsed.data;
      const dob = parseUtcDateOnly(data.dateOfBirth);
      const now = new Date();
      const ageYears = calcAge(dob, now, data.timezone);
      if (ageYears < 5 || ageYears > 120) {
        throw new AppError(
          400,
          "INVALID_DATE_OF_BIRTH",
          "dateOfBirth must correspond to an age between 5 and 120 years"
        );
      }

      const bmi = calcBmi(data.weightKg, data.heightCm);
      const bmiAssessment = bmiCategory(bmi, ageYears);
      const bmr = calcBmr({
        weightKg: data.weightKg,
        heightCm: data.heightCm,
        ageYears,
        sexForEquations: data.sexForEquations ?? null,
      });
      const tdee = calcTdee(bmr, data.activityLevel);
      const energyTarget = suggestEnergyTarget({
        tdee,
        goalDirection: data.goalDirection,
        ageYears,
        bmi,
        specialisedNeedsFlag: data.specialisedNeedsFlag,
      });
      const startingTargets = suggestStartingTargets({
        weightKg: data.weightKg,
        ageYears,
        specialisedNeedsFlag: data.specialisedNeedsFlag,
        energyTarget,
        activityLevel: data.activityLevel,
        goalDirection: data.goalDirection,
        goals: data.goals,
        heightCm: data.heightCm,
        bmi,
      });

      const auth = req.auth!;
      const result = await withUserDb(
        auth.user.id,
        async (tx) => {
          const existing = await tx.userProfile.findUnique({
            where: { userId: auth.user.id },
            select: { onboardingCompletedAt: true },
          });

          const alreadyCompleted = Boolean(existing?.onboardingCompletedAt);
          const completedAt = existing?.onboardingCompletedAt ?? now;

          const profileData = {
            dateOfBirth: dob,
            timezone: data.timezone,
            country: data.country.toUpperCase(),
            genderIdentity: data.genderIdentity ?? null,
            sexForEquations: data.sexForEquations ?? null,
            heightCm: data.heightCm,
            activityLevel: data.activityLevel,
            goalDirection: data.goalDirection,
            goals: data.goals,
            dietType: data.dietType,
            allergies: data.allergies,
            foodsAvoided: data.foodsAvoided,
            monthlyFoodBudgetInr: data.monthlyFoodBudgetInr ?? null,
            livesInHostelOrPg: data.livesInHostelOrPg ?? null,
            hasFridge: data.hasFridge ?? null,
            hasKettleOrCooking: data.hasKettleOrCooking ?? null,
            specialisedNeedsFlag: data.specialisedNeedsFlag,
            onboardingCompletedAt: completedAt,
          };

          if (data.displayName && typeof tx.user?.update === "function") {
            await tx.user.update({
              where: { id: auth.user.id },
              data: { name: data.displayName },
            });
          }

          const profile = await tx.userProfile.upsert({
            where: { userId: auth.user.id },
            update: profileData,
            create: {
              userId: auth.user.id,
              ...profileData,
            },
            select: PROFILE_SELECT,
          });

          let bodyMetric;
          if (alreadyCompleted) {
            bodyMetric = await tx.bodyMetric.findFirst({
              where: { userId: auth.user.id },
              orderBy: { recordedAt: "asc" },
            });
          } else {
            bodyMetric = await tx.bodyMetric.create({
              data: {
                userId: auth.user.id,
                recordedAt: now,
                weightKg: data.weightKg,
                heightCm: data.heightCm,
                waistCm: data.waistCm ?? null,
                source: "MANUAL",
              },
            });

            // Also seed initial WeightEntry & BodyMeasurement so Health → Body starts populated
            const localToday = parseDateStringToUtcDate(getLocalDateString(now, data.timezone));
            if (typeof tx.weightEntry?.create === "function") {
              const existingWeight = await tx.weightEntry.findUnique({
                where: {
                  userId_clientRequestId: {
                    userId: auth.user.id,
                    clientRequestId: "onboarding:initial-weight",
                  },
                },
              });
              if (!existingWeight) {
                await tx.weightEntry.create({
                  data: {
                    userId: auth.user.id,
                    measuredAt: now,
                    logDate: localToday,
                    weightKg: Number(data.weightKg.toFixed(2)),
                    notes: "Initial onboarding weight",
                    source: "MANUAL",
                    clientRequestId: "onboarding:initial-weight",
                  },
                });
              }
            }

            if (data.waistCm != null && typeof tx.bodyMeasurement?.create === "function") {
              const existingMeas = await tx.bodyMeasurement.findUnique({
                where: {
                  userId_clientRequestId: {
                    userId: auth.user.id,
                    clientRequestId: "onboarding:initial-measurement",
                  },
                },
              });
              if (!existingMeas) {
                await tx.bodyMeasurement.create({
                  data: {
                    userId: auth.user.id,
                    measuredAt: now,
                    logDate: localToday,
                    waistCm: data.waistCm,
                    notes: "Initial onboarding measurement",
                    source: "MANUAL",
                    clientRequestId: "onboarding:initial-measurement",
                  },
                });
              }
            }

            for (const item of startingTargets.targets) {
              await tx.nutritionTarget.create({
                data: {
                  userId: auth.user.id,
                  key: item.key,
                  value: item.value,
                  unit: item.unit,
                  effectiveFrom: now,
                  origin: item.origin,
                  note: item.note,
                },
              });
            }
          }

          const storedTargets = await tx.nutritionTarget.findMany({
            where: { userId: auth.user.id },
            orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
          });

          await ensureDefaultHabits(tx, auth.user.id);

          return { profile, bodyMetric, storedTargets, idempotentReplay: alreadyCompleted };
        },
        db
      );

      res.status(200).json({
        profile: result.profile,
        bodyMetric: result.bodyMetric,
        assessment: {
          ageYears,
          bmi: bmiAssessment,
          bmr,
          tdee,
          energyTarget,
        },
        startingTargets,
        targets: result.storedTargets,
        idempotentReplay: result.idempotentReplay,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
