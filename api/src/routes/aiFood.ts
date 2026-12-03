import type { PrismaClient } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { withUserDb } from "../db.js";
import {
  checkDailyAiQuota,
  matchAiItemsToFoods,
  type CandidateFoodForMatch,
} from "../domain/aiFood.js";
import {
  DEFAULT_TIMEZONE,
  getLocalDateString,
  parseDateStringToUtcDate,
} from "../domain/habits.js";
import type { AppEnv } from "../env.js";
import { createGroqFoodProvider } from "../lib/ai/groqProvider.js";
import type { AiFoodProvider } from "../lib/ai/types.js";
import { AppError } from "../lib/errors.js";
import { createRequireAuth } from "../middleware/auth.js";
import { createCsrfMiddleware } from "../middleware/csrf.js";

const estimateTextSchema = z.object({
  text: z.string().trim().min(2, "Please describe what you ate").max(600),
  mealType: z
    .enum([
      "BREAKFAST",
      "LUNCH",
      "DINNER",
      "MORNING_SNACK",
      "EVENING_SNACK",
      "OTHER",
    ])
    .optional(),
});

const estimatePhotoSchema = z.object({
  imageBase64: z
    .string()
    .trim()
    .min(20, "Image payload is required")
    .max(2_200_000, "Compressed photo exceeds 2 MB limit"),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  notes: z.string().trim().max(300).optional(),
});

export function createAiFoodRouter(deps: {
  env: AppEnv;
  db: PrismaClient;
  aiProvider?: AiFoodProvider;
}): Router {
  const { env, db } = deps;
  const aiProvider = deps.aiProvider ?? createGroqFoodProvider(env);
  const dailyLimit = env.AI_DAILY_USER_LIMIT ?? 10;
  const router = Router();
  const requireAuth = createRequireAuth(db);
  const requireCsrf = createCsrfMiddleware(env);
  const inFlightCounts = new Map<string, number>();

  function reserveInFlightSlot(userId: string, usedToday: number, limit: number): boolean {
    const active = inFlightCounts.get(userId) ?? 0;
    if (usedToday + active >= limit) return false;
    inFlightCounts.set(userId, active + 1);
    return true;
  }

  function releaseInFlightSlot(userId: string) {
    const active = inFlightCounts.get(userId) ?? 0;
    if (active <= 1) inFlightCounts.delete(userId);
    else inFlightCounts.set(userId, active - 1);
  }

  async function getQuotaForUser(userId: string) {
    return withUserDb(
      userId,
      async (tx) => {
        const profile = await tx.userProfile.findUnique({
          where: { userId },
          select: { timezone: true },
        });
        const tz = profile?.timezone || DEFAULT_TIMEZONE;
        const today = getLocalDateString(new Date(), tz);
        const logDate = parseDateStringToUtcDate(today);

        const usedToday = await tx.aiUsageLog.count({
          where: { userId, logDate, status: "SUCCESS" },
        });
        return {
          today,
          logDate,
          quota: checkDailyAiQuota(usedToday, dailyLimit),
        };
      },
      db
    );
  }

  async function loadCandidateFoods(userId: string): Promise<CandidateFoodForMatch[]> {
    return withUserDb(
      userId,
      async (tx) => {
        const foods = await tx.food.findMany({
          where: {
            isActive: true,
            OR: [{ ownerUserId: null }, { ownerUserId: userId }],
          },
          select: {
            id: true,
            name: true,
            aliases: true,
            basis: true,
            servings: {
              select: { id: true, label: true, amountInBasis: true, isDefault: true },
            },
          },
          take: 400,
        });
        return foods.map((f) => ({
          id: f.id,
          name: f.name,
          aliases: f.aliases,
          basis: f.basis === "ML" ? "ML" : "G",
          servings: f.servings,
        }));
      },
      db
    );
  }

  async function recordUsage(
    userId: string,
    logDate: Date,
    requestType: "TEXT_ESTIMATE" | "PHOTO_ESTIMATE",
    model: string,
    status: "SUCCESS" | "RATE_LIMITED" | "FAILED"
  ) {
    await withUserDb(
      userId,
      (tx) =>
        tx.aiUsageLog.create({
          data: {
            userId,
            logDate,
            requestType,
            provider: aiProvider.providerName,
            model,
            status,
          },
        }),
      db
    );
  }

  // GET /api/ai/status
  router.get("/ai/status", requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const [{ quota }, activeModels] = await Promise.all([
        getQuotaForUser(userId),
        aiProvider.resolveActiveModels(),
      ]);
      res.json({
        configured: aiProvider.isConfigured(),
        dailyLimit: quota.limit,
        usedToday: quota.used,
        remainingToday: quota.remaining,
        activeTextModel: activeModels.textModel,
        activeVisionModel: activeModels.visionModel,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/ai/estimate-text
  router.post("/ai/estimate-text", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = estimateTextSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid food text input", body.error.flatten());
      }

      if (!aiProvider.isConfigured()) {
        throw new AppError(
          503,
          "AI_NOT_CONFIGURED",
          "AI food estimation is not configured on this server. You can log your meal manually."
        );
      }

      const { logDate, quota } = await getQuotaForUser(userId);
      if (!quota.allowed || !reserveInFlightSlot(userId, quota.used, quota.limit)) {
        await recordUsage(userId, logDate, "TEXT_ESTIMATE", aiProvider.getTextModel(), "RATE_LIMITED");
        throw new AppError(
          429,
          "AI_DAILY_LIMIT_REACHED",
          `Daily AI estimate limit (${quota.limit}) reached for today. Please log manually.`
        );
      }

      try {
        const result = await aiProvider.analyzeFoodText(body.data);
        const candidates = await loadCandidateFoods(userId);
        const items = matchAiItemsToFoods(result.items, candidates);
        await recordUsage(userId, logDate, "TEXT_ESTIMATE", result.model, "SUCCESS");

        res.json({
          isEstimate: true,
          source: "AI_CONFIRMED",
          provider: result.provider,
          model: result.model,
          notes: result.rawNotes ?? null,
          items,
          quota: checkDailyAiQuota(quota.used + 1, quota.limit),
        });
      } catch (err) {
        const status = err instanceof AppError && err.statusCode === 429 ? "RATE_LIMITED" : "FAILED";
        await recordUsage(userId, logDate, "TEXT_ESTIMATE", aiProvider.getTextModel(), status);
        throw err;
      } finally {
        releaseInFlightSlot(userId);
      }
    } catch (err) {
      next(err);
    }
  });

  // POST /api/ai/estimate-photo (strictly in-memory; never persisted to disk/DB/storage)
  router.post("/ai/estimate-photo", requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const userId = req.auth!.user.id;
      const body = estimatePhotoSchema.safeParse(req.body);
      if (!body.success) {
        throw new AppError(400, "VALIDATION_ERROR", "Invalid photo input", body.error.flatten());
      }

      if (!aiProvider.isConfigured()) {
        throw new AppError(
          503,
          "AI_NOT_CONFIGURED",
          "AI food estimation is not configured on this server. You can log your meal manually."
        );
      }

      const { logDate, quota } = await getQuotaForUser(userId);
      if (!quota.allowed || !reserveInFlightSlot(userId, quota.used, quota.limit)) {
        await recordUsage(userId, logDate, "PHOTO_ESTIMATE", aiProvider.getVisionModel(), "RATE_LIMITED");
        throw new AppError(
          429,
          "AI_DAILY_LIMIT_REACHED",
          `Daily AI estimate limit (${quota.limit}) reached for today. Please log manually.`
        );
      }

      try {
        const result = await aiProvider.analyzeFoodPhoto({
          imageBase64: body.data.imageBase64,
          mimeType: body.data.mimeType,
          notes: body.data.notes,
        });
        // Discard reference immediately after provider call
        body.data.imageBase64 = "";

        const candidates = await loadCandidateFoods(userId);
        const items = matchAiItemsToFoods(result.items, candidates);
        await recordUsage(userId, logDate, "PHOTO_ESTIMATE", result.model, "SUCCESS");

        res.json({
          isEstimate: true,
          source: "AI_CONFIRMED",
          provider: result.provider,
          model: result.model,
          notes: result.rawNotes ?? null,
          items,
          quota: checkDailyAiQuota(quota.used + 1, quota.limit),
        });
      } catch (err) {
        const status = err instanceof AppError && err.statusCode === 429 ? "RATE_LIMITED" : "FAILED";
        await recordUsage(userId, logDate, "PHOTO_ESTIMATE", aiProvider.getVisionModel(), status);
        throw err;
      } finally {
        releaseInFlightSlot(userId);
      }
    } catch (err) {
      next(err);
    }
  });

  return router;
}
