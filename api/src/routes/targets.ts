import type { PrismaClient, TargetKey } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import type { AppEnv } from "../env.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

const targetKeySchema = z.enum([
  "KCAL",
  "PROTEIN_G",
  "FIBRE_G",
  "WATER_ML",
  "FRUIT_SERVINGS",
  "VEG_G",
  "DAIRY_ML",
  "WEIGHT_KG",
  "SLEEP_DURATION_MIN",
]);

const DEFAULT_UNITS: Record<TargetKey, string> = {
  KCAL: "kcal",
  PROTEIN_G: "g",
  FIBRE_G: "g",
  WATER_ML: "ml",
  FRUIT_SERVINGS: "servings",
  VEG_G: "g",
  DAIRY_ML: "ml",
  WEIGHT_KG: "kg",
  SLEEP_DURATION_MIN: "min",
};

const putTargetBodySchema = z.object({
  value: z.number().positive("value must be greater than 0").max(20000),
  unit: z.string().trim().min(1).max(20).optional(),
  effectiveFrom: z.string().datetime({ offset: true }).optional(),
  note: z.string().trim().max(300).nullable().optional(),
});

export function createTargetsRouter(deps: { env: AppEnv; db: PrismaClient }): Router {
  const { env, db } = deps;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);

  router.get("/targets", requireAuth, async (req, res, next) => {
    try {
      const auth = req.auth!;
      const now = new Date();

      const rows = await withUserDb(
        auth.user.id,
        (tx) =>
          tx.nutritionTarget.findMany({
            where: { userId: auth.user.id },
            orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
          }),
        db
      );

      const current: Partial<Record<TargetKey, (typeof rows)[number]>> = {};
      const history: Partial<Record<TargetKey, (typeof rows)[number][]>> = {};

      for (const row of rows) {
        const key = row.key as TargetKey;
        if (!history[key]) {
          history[key] = [];
        }
        history[key]!.push(row);

        if (!current[key] && row.effectiveFrom.getTime() <= now.getTime()) {
          current[key] = row;
        }
      }

      res.json({ current, history });
    } catch (err) {
      next(err);
    }
  });

  router.put("/targets/:key", requireCsrf, requireAuth, async (req, res, next) => {
    try {
      const parsedKey = targetKeySchema.safeParse(req.params.key);
      if (!parsedKey.success) {
        throw new AppError(400, "INVALID_TARGET_KEY", "Unsupported nutrition target key");
      }

      const parsedBody = putTargetBodySchema.safeParse(req.body);
      if (!parsedBody.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid target payload", {
          issues: parsedBody.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message,
          })),
        });
      }

      const key = parsedKey.data;
      const body = parsedBody.data;
      const effectiveFrom = body.effectiveFrom ? new Date(body.effectiveFrom) : new Date();
      const unit = body.unit ?? DEFAULT_UNITS[key];
      const auth = req.auth!;

      const target = await withUserDb(
        auth.user.id,
        (tx) =>
          tx.nutritionTarget.create({
            data: {
              userId: auth.user.id,
              key,
              value: body.value,
              unit,
              effectiveFrom,
              origin: "USER_SET",
              note: body.note ?? "User-set target",
            },
          }),
        db
      );

      res.status(201).json({ target });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
