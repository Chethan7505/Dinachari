import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { withUserDb } from "../db.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";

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
            select: {
              userId: true,
              dateOfBirth: true,
              timezone: true,
              country: true,
              onboardingCompletedAt: true,
            },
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
