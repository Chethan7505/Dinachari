import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PrismaClient } from "@prisma/client";
import cookieParser from "cookie-parser";
import express from "express";
import { getPrismaClient, isUsingMockDb } from "./db.js";
import { getEnv, isGoogleOAuthConfigured, type AppEnv } from "./env.js";
import { errorHandler } from "./lib/errors.js";
import { googleOidcProvider, mockOidcProvider, type OidcProvider } from "./lib/oidc.js";
import { createAuthRouter } from "./routes/auth.js";
import { createAccountRouter } from "./routes/account.js";
import { createAiFoodRouter } from "./routes/aiFood.js";
import { createAnalyticsRouter } from "./routes/analytics.js";
import { createDashboardRouter } from "./routes/dashboard.js";
import { createEatNextRouter } from "./routes/eatNext.js";
import { createFoodsRouter } from "./routes/foods.js";
import { createHealthRouter } from "./routes/health.js";
import { createInventoryRouter } from "./routes/inventory.js";
import { createLifeModesRouter } from "./routes/lifeModes.js";
import { createMealPlansRouter } from "./routes/mealPlans.js";
import { createMealsRouter } from "./routes/meals.js";
import { createMessMenuRouter } from "./routes/messMenu.js";
import { createMilestonesRouter } from "./routes/milestones.js";
import { createNotificationsRouter } from "./routes/notifications.js";
import { createOnboardingRouter } from "./routes/onboarding.js";
import { createProfileRouter } from "./routes/profile.js";
import { createRecipesRouter } from "./routes/recipes.js";
import { createSupplementsRouter } from "./routes/supplements.js";
import { createTargetsRouter } from "./routes/targets.js";
import { createWearablesRouter } from "./routes/wearables.js";
import { createWorkoutsRouter } from "./routes/workouts.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveWebDistDir(): string | null {
  const candidates = [
    path.resolve(__dirname, "../../web/dist"),
    path.resolve(__dirname, "../../../web/dist"),
    path.resolve(process.cwd(), "web/dist"),
    path.resolve(process.cwd(), "../web/dist"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "index.html"))) {
      return dir;
    }
  }
  return null;
}

export interface AppDependencies {
  env?: AppEnv;
  db?: PrismaClient;
  oidc?: OidcProvider;
  aiProvider?: import("./lib/ai/types.js").AiFoodProvider;
  pushProvider?: import("./lib/push.js").WebPushProvider;
  fetchImpl?: typeof fetch;
}

export function createApp(deps: AppDependencies = {}) {
  const env = deps.env ?? getEnv();
  const db = deps.db ?? getPrismaClient();
  const oidc =
    deps.oidc ?? (isGoogleOAuthConfigured() ? googleOidcProvider : mockOidcProvider);

  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use("/api/ai", express.json({ limit: "3mb" }));
  app.use("/api/account/restore", express.json({ limit: "5mb" }));
  app.use("/api/wearables", express.json({ limit: "2mb" }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  // Security headers on all responses (keep X-Frame-Options: DENY on API endpoints only so SPA pages can render inside preview iframes)
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.path.startsWith("/api")) {
      res.setHeader("X-Frame-Options", "DENY");
    }
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()");
    next();
  });

  app.get("/api/health", async (_req, res) => {
    let dbStatus: "connected" | "mock" | "error" = isUsingMockDb() ? "mock" : "connected";
    if (dbStatus === "connected") {
      try {
        if (typeof (db as { $queryRaw?: unknown }).$queryRaw === "function") {
          await db.$queryRaw`SELECT 1`;
        }
      } catch {
        dbStatus = "error";
      }
    }
    res.json({
      ok: true,
      status: "ok",
      db: dbStatus,
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/auth", createAuthRouter({ env, db, oidc }));
  app.use("/api", createProfileRouter({ env, db }));
  app.use("/api", createOnboardingRouter({ env, db }));
  app.use("/api", createTargetsRouter({ env, db }));
  app.use("/api", createDashboardRouter({ env, db }));
  app.use("/api", createFoodsRouter({ env, db, fetchImpl: deps.fetchImpl }));
  app.use("/api", createRecipesRouter({ env, db }));
  app.use("/api", createMealsRouter({ env, db }));
  app.use("/api", createMessMenuRouter({ env, db }));
  app.use("/api", createEatNextRouter({ db }));
  app.use("/api", createHealthRouter({ env, db }));
  app.use("/api", createSupplementsRouter({ env, db }));
  app.use("/api", createWorkoutsRouter({ env, db }));
  app.use("/api", createNotificationsRouter({ env, db, pushProvider: deps.pushProvider }));
  app.use("/api", createInventoryRouter({ env, db }));
  app.use("/api", createAnalyticsRouter({ db }));
  app.use("/api", createAiFoodRouter({ env, db, aiProvider: deps.aiProvider }));
  app.use("/api", createWearablesRouter({ env, db }));
  app.use("/api", createLifeModesRouter({ env, db }));
  app.use("/api", createMilestonesRouter({ env, db }));
  app.use("/api", createMealPlansRouter({ env, db }));
  app.use("/api", createAccountRouter({ env, db }));

  app.use("/api", (_req, res) => {
    res.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: "Route not found",
      },
    });
  });

  const webDistDir = env.NODE_ENV !== "test" ? resolveWebDistDir() : null;
  if (webDistDir) {
    app.use((req, res, next) => {
      if (req.path === "/sw.js") {
        res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      }
      next();
    });
    app.use(express.static(webDistDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(webDistDir, "index.html"));
    });
  } else {
    app.use((_req, res) => {
      res.status(404).json({
        error: {
          code: "NOT_FOUND",
          message: "Route not found",
        },
      });
    });
  }

  app.use(errorHandler);
  return app;
}
