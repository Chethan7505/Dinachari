import type { PrismaClient } from "@prisma/client";
import cookieParser from "cookie-parser";
import express from "express";
import { getPrismaClient } from "./db.js";
import { getEnv, type AppEnv } from "./env.js";
import { errorHandler } from "./lib/errors.js";
import { googleOidcProvider, type OidcProvider } from "./lib/oidc.js";
import { createAuthRouter } from "./routes/auth.js";
import { createAccountRouter } from "./routes/account.js";
import { createAiFoodRouter } from "./routes/aiFood.js";
import { createAnalyticsRouter } from "./routes/analytics.js";
import { createDashboardRouter } from "./routes/dashboard.js";
import { createFoodsRouter } from "./routes/foods.js";
import { createHealthRouter } from "./routes/health.js";
import { createInventoryRouter } from "./routes/inventory.js";
import { createMealsRouter } from "./routes/meals.js";
import { createNotificationsRouter } from "./routes/notifications.js";
import { createOnboardingRouter } from "./routes/onboarding.js";
import { createProfileRouter } from "./routes/profile.js";
import { createSupplementsRouter } from "./routes/supplements.js";
import { createTargetsRouter } from "./routes/targets.js";
import { createWearablesRouter } from "./routes/wearables.js";
import { createWorkoutsRouter } from "./routes/workouts.js";

export interface AppDependencies {
  env?: AppEnv;
  db?: PrismaClient;
  oidc?: OidcProvider;
  aiProvider?: import("./lib/ai/types.js").AiFoodProvider;
}

export function createApp(deps: AppDependencies = {}) {
  const env = deps.env ?? getEnv();
  const db = deps.db ?? getPrismaClient();
  const oidc = deps.oidc ?? googleOidcProvider;

  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use("/api/ai", express.json({ limit: "3mb" }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  // Security headers on all API responses
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()");
    next();
  });

  app.get("/api/health", async (_req, res) => {
    let dbStatus: "connected" | "error" = "connected";
    try {
      if (typeof (db as { $queryRaw?: unknown }).$queryRaw === "function") {
        await db.$queryRaw`SELECT 1`;
      }
    } catch {
      dbStatus = "error";
    }
    res.json({
      ok: true,
      status: "ok",
      db: dbStatus,
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/auth", createAuthRouter({ env, db, oidc }));
  app.use("/api", createProfileRouter({ db }));
  app.use("/api", createOnboardingRouter({ env, db }));
  app.use("/api", createTargetsRouter({ env, db }));
  app.use("/api", createDashboardRouter({ env, db }));
  app.use("/api", createFoodsRouter({ env, db }));
  app.use("/api", createMealsRouter({ env, db }));
  app.use("/api", createHealthRouter({ env, db }));
  app.use("/api", createSupplementsRouter({ env, db }));
  app.use("/api", createWorkoutsRouter({ env, db }));
  app.use("/api", createNotificationsRouter({ env, db }));
  app.use("/api", createInventoryRouter({ env, db }));
  app.use("/api", createAnalyticsRouter({ db }));
  app.use("/api", createAiFoodRouter({ env, db, aiProvider: deps.aiProvider }));
  app.use("/api", createWearablesRouter({ env, db }));
  app.use("/api", createAccountRouter({ env, db }));

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: "Route not found",
      },
    });
  });

  app.use(errorHandler);
  return app;
}
