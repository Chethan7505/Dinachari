import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import {
  calcAge,
  calcBmi,
  calcBmr,
  calcTdee,
  suggestEnergyTarget,
  suggestStartingTargets,
  type ActivityLevel,
  type GoalDirection,
  type SexForEquations,
} from "../domain/nutrition.js";
import { normalizeWaterPresets } from "../domain/lifeModes.js";
import { getEnv, type AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

export const PROFILE_SELECT = {
  userId: true,
  dateOfBirth: true,
  timezone: true,
  country: true,
  genderIdentity: true,
  sexForEquations: true,
  heightCm: true,
  activityLevel: true,
  goalDirection: true,
  goals: true,
  dietType: true,
  allergies: true,
  foodsAvoided: true,
  monthlyFoodBudgetInr: true,
  livesInHostelOrPg: true,
  hasFridge: true,
  hasKettleOrCooking: true,
  waterPresetsMl: true,
  specialisedNeedsFlag: true,
  onboardingCompletedAt: true,
} as const;

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1, "Name cannot be empty").max(80).optional(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "dateOfBirth must be YYYY-MM-DD")
    .optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  country: z.string().trim().min(2).max(2).optional(),
  genderIdentity: z.string().trim().min(1).max(80).nullable().optional(),
  sexForEquations: z.enum(["MALE", "FEMALE"]).nullable().optional(),
  heightCm: z.number().min(80).max(250).optional(),
  activityLevel: z.enum(["SEDENTARY", "LIGHT", "MODERATE", "VERY", "EXTREME"]).optional(),
  goalDirection: z.enum(["GAIN", "MAINTAIN", "LOSE"]).optional(),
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
    .optional(),
  dietType: z
    .enum(["VEGETARIAN", "EGGETARIAN", "NON_VEGETARIAN", "VEGAN", "OTHER"])
    .optional(),
  allergies: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  foodsAvoided: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
  monthlyFoodBudgetInr: z.number().int().min(0).max(1_000_000).nullable().optional(),
  livesInHostelOrPg: z.boolean().nullable().optional(),
  hasFridge: z.boolean().nullable().optional(),
  hasKettleOrCooking: z.boolean().nullable().optional(),
  waterPresetsMl: z.array(z.number().int().min(50).max(2000)).min(2).max(4).optional(),
  specialisedNeedsFlag: z.boolean().optional(),
  recalculateTargets: z.boolean().optional(),
});

function parseUtcDateOnly(isoDate: string): Date {
  const parsed = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== isoDate) {
    throw new AppError(400, "INVALID_DATE_OF_BIRTH", "Invalid calendar date for dateOfBirth");
  }
  return parsed;
}

export function createProfileRouter(deps: { db: PrismaClient; env?: AppEnv }): Router {
  const { db } = deps;
  const env = deps.env ?? getEnv();
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  router.get("/profile", requireAuth, async (req, res, next) => {
    try {
      const auth = req.auth!;
      const profile = await withUserDb(
        auth.user.id,
        (tx) =>
          tx.userProfile.findUnique({
            where: { userId: auth.user.id },
            select: PROFILE_SELECT,
          }),
        db
      );

      if (!profile) {
        throw new AppError(404, "PROFILE_NOT_FOUND", "User profile not found");
      }

      res.json({ profile });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/profile", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsed = updateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid profile update", {
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        });
      }

      const data = parsed.data;
      const now = new Date();
      let dobDate: Date | undefined;
      if (data.dateOfBirth !== undefined) {
        dobDate = parseUtcDateOnly(data.dateOfBirth);
        const ageYears = calcAge(dobDate, now, data.timezone);
        if (ageYears < 5 || ageYears > 120) {
          throw new AppError(
            400,
            "INVALID_DATE_OF_BIRTH",
            "dateOfBirth must correspond to an age between 5 and 120 years"
          );
        }
      }

      const auth = req.auth!;
      const result = await withUserDb(
        auth.user.id,
        async (tx) => {
          const existing = await tx.userProfile.findUnique({
            where: { userId: auth.user.id },
            select: PROFILE_SELECT,
          });
          if (!existing) {
            throw new AppError(404, "PROFILE_NOT_FOUND", "User profile not found");
          }

          let updatedName = auth.user.name;
          if (data.displayName !== undefined) {
            const u = await tx.user.update({
              where: { id: auth.user.id },
              data: { name: data.displayName },
              select: { name: true },
            });
            updatedName = u.name;
          }

          const profile = await tx.userProfile.update({
            where: { userId: auth.user.id },
            data: {
              ...(dobDate !== undefined ? { dateOfBirth: dobDate } : {}),
              ...(data.timezone !== undefined ? { timezone: data.timezone } : {}),
              ...(data.country !== undefined ? { country: data.country.toUpperCase() } : {}),
              ...(data.genderIdentity !== undefined
                ? { genderIdentity: data.genderIdentity }
                : {}),
              ...(data.sexForEquations !== undefined
                ? { sexForEquations: data.sexForEquations }
                : {}),
              ...(data.heightCm !== undefined ? { heightCm: data.heightCm } : {}),
              ...(data.activityLevel !== undefined
                ? { activityLevel: data.activityLevel }
                : {}),
              ...(data.goalDirection !== undefined
                ? { goalDirection: data.goalDirection }
                : {}),
              ...(data.goals !== undefined ? { goals: data.goals } : {}),
              ...(data.dietType !== undefined ? { dietType: data.dietType } : {}),
              ...(data.allergies !== undefined ? { allergies: data.allergies } : {}),
              ...(data.foodsAvoided !== undefined ? { foodsAvoided: data.foodsAvoided } : {}),
              ...(data.monthlyFoodBudgetInr !== undefined
                ? { monthlyFoodBudgetInr: data.monthlyFoodBudgetInr }
                : {}),
              ...(data.livesInHostelOrPg !== undefined
                ? { livesInHostelOrPg: data.livesInHostelOrPg }
                : {}),
              ...(data.hasFridge !== undefined ? { hasFridge: data.hasFridge } : {}),
              ...(data.hasKettleOrCooking !== undefined
                ? { hasKettleOrCooking: data.hasKettleOrCooking }
                : {}),
              ...(data.waterPresetsMl !== undefined
                ? { waterPresetsMl: normalizeWaterPresets(data.waterPresetsMl) }
                : {}),
              ...(data.specialisedNeedsFlag !== undefined
                ? { specialisedNeedsFlag: data.specialisedNeedsFlag }
                : {}),
            },
            select: PROFILE_SELECT,
          });

          const updatedTargetKeys: string[] = [];
          const skippedUserSetKeys: string[] = [];

          if (
            data.recalculateTargets &&
            profile.dateOfBirth &&
            profile.heightCm &&
            profile.activityLevel &&
            profile.goalDirection
          ) {
            const [latestWeight, latestBodyMetric, existingTargets] = await Promise.all([
              typeof tx.weightEntry?.findFirst === "function"
                ? tx.weightEntry.findFirst({
                    where: { userId: auth.user.id, deletedAt: null },
                    orderBy: { measuredAt: "desc" },
                    select: { weightKg: true },
                  })
                : Promise.resolve(null),
              tx.bodyMetric.findFirst({
                where: { userId: auth.user.id },
                orderBy: { recordedAt: "desc" },
                select: { weightKg: true },
              }),
              tx.nutritionTarget.findMany({
                where: { userId: auth.user.id },
                orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
              }),
            ]);

            const weightKg = latestWeight?.weightKg ?? latestBodyMetric?.weightKg ?? null;
            if (weightKg !== null) {
              const ageYears = calcAge(profile.dateOfBirth, now, profile.timezone);
              const bmi = calcBmi(weightKg, profile.heightCm);
              const bmr = calcBmr({
                weightKg,
                heightCm: profile.heightCm,
                ageYears,
                sexForEquations: (profile.sexForEquations as SexForEquations | null) ?? null,
              });
              const tdee = calcTdee(bmr, profile.activityLevel as ActivityLevel);
              const energyTarget = suggestEnergyTarget({
                tdee,
                goalDirection: profile.goalDirection as GoalDirection,
                ageYears,
                bmi,
                specialisedNeedsFlag: profile.specialisedNeedsFlag,
              });
              const suggested = suggestStartingTargets({
                weightKg,
                ageYears,
                specialisedNeedsFlag: profile.specialisedNeedsFlag,
                energyTarget,
                activityLevel: profile.activityLevel as ActivityLevel,
                goalDirection: profile.goalDirection as GoalDirection,
                goals: profile.goals ?? [],
                heightCm: profile.heightCm,
                bmi,
              });

              const latestOriginByKey = new Map<string, string>();
              for (const t of existingTargets) {
                if (!latestOriginByKey.has(t.key)) {
                  latestOriginByKey.set(t.key, t.origin);
                }
              }

              for (const item of suggested.targets) {
                if (latestOriginByKey.get(item.key) === "USER_SET") {
                  skippedUserSetKeys.push(item.key);
                  continue;
                }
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
                updatedTargetKeys.push(item.key);
              }
            }
          }

          return {
            profile,
            displayName: updatedName,
            recalculation: data.recalculateTargets
              ? { updatedTargetKeys, skippedUserSetKeys }
              : null,
          };
        },
        db
      );

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

