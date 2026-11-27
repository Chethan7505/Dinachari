import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { withUserDb } from "../db.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";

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
  specialisedNeedsFlag: true,
  onboardingCompletedAt: true,
} as const;

export function createProfileRouter(deps: { db: PrismaClient }): Router {
  const { db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);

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

  return router;
}
