import type { PrismaClient } from "@prisma/client";
import express, { type Express } from "express";
import { createApp } from "./src/app.js";
import { assertNonBypassRlsRole, getPrismaClient, isUsingMockDb } from "./src/db.js";
import { getEnv, getEnvWarnings, type AppEnv } from "./src/env.js";
import { AppError, errorHandler } from "./src/lib/errors.js";

interface BootState {
  env: AppEnv;
  db: PrismaClient;
  innerApp: Express;
}

let bootState: BootState | null = null;
let bootError: Error | null = null;
let roleVerified = false;
let inFlightRoleCheck: Promise<void> | null = null;

function ensureBooted(): BootState {
  if (bootState) return bootState;
  if (bootError) throw bootError;
  try {
    const env = getEnv();
    const db = getPrismaClient();
    const innerApp = createApp({ env, db });
    roleVerified = isUsingMockDb();
    bootState = { env, db, innerApp };
    return bootState;
  } catch (err) {
    bootError = err instanceof Error ? err : new Error(String(err));
    console.error("[Dinachari] Serverless boot failed:", bootError.message);
    throw bootError;
  }
}

async function ensureRlsRoleVerified(db: PrismaClient): Promise<void> {
  if (roleVerified || isUsingMockDb()) {
    roleVerified = true;
    return;
  }
  if (!inFlightRoleCheck) {
    inFlightRoleCheck = assertNonBypassRlsRole(db)
      .then(() => {
        roleVerified = true;
      })
      .finally(() => {
        inFlightRoleCheck = null;
      });
  }
  await inFlightRoleCheck;
}

// Eagerly initialize outside request handlers (satisfies express-rate-limit startup check),
// while catching any unexpected boot error so the serverless function never crashes on load.
try {
  ensureBooted();
} catch {
  // Error is recorded in bootError and surfaced cleanly as JSON on incoming requests.
}

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

// Health endpoint reports live DB connectivity and RLS role status without crashing the function.
app.get("/api/health", async (_req, res) => {
  try {
    const { db } = ensureBooted();
    const warnings = getEnvWarnings();
    if (isUsingMockDb()) {
      res.json({
        ok: true,
        status: "ok",
        db: "mock",
        ...(warnings.length > 0 ? { envWarnings: warnings } : {}),
        timestamp: new Date().toISOString(),
      });
      return;
    }

    await db.$queryRaw`SELECT 1`;
    await ensureRlsRoleVerified(db);

    let schemaStatus: "up_to_date" | "migrations_pending" = "up_to_date";
    try {
      const schemaRows = await db.$queryRaw<Array<{ has_water_presets: boolean; has_milestones: boolean }>>`
        SELECT
          EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'user_profiles' AND column_name = 'water_presets_ml'
          ) AS has_water_presets,
          to_regclass('public.milestones') IS NOT NULL AS has_milestones
      `;
      const row = schemaRows[0];
      if (!row || !row.has_water_presets || !row.has_milestones) {
        schemaStatus = "migrations_pending";
      }
    } catch {
      schemaStatus = "migrations_pending";
    }

    res.json({
      ok: true,
      status: "ok",
      db: "connected",
      schema: schemaStatus,
      ...(schemaStatus === "migrations_pending"
        ? {
            schemaHint:
              "Pending Prisma migrations detected on Neon. Set DIRECT_URL in Vercel or run `npm run db:migrate --workspace=@dinachari/api`.",
          }
        : {}),
      ...(warnings.length > 0 ? { envWarnings: warnings } : {}),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Health check failed";
    console.error("[Dinachari] /api/health check failed:", message);
    const isRlsError = /Row Level Security|BYPASSRLS|SUPERUSER/i.test(message);
    res.status(503).json({
      ok: false,
      status: "error",
      db: "error",
      code: isRlsError ? "DB_ROLE_UNSAFE" : "DB_UNAVAILABLE",
      message: isRlsError
        ? message
        : "Database connection failed. Check DATABASE_URL and Prisma deployment configuration.",
      timestamp: new Date().toISOString(),
    });
  }
});

app.use(async (req, res, next) => {
  let state: BootState;
  try {
    state = ensureBooted();
  } catch (err) {
    next(
      new AppError(
        503,
        "STARTUP_ERROR",
        err instanceof Error ? err.message : "Server initialization failed"
      )
    );
    return;
  }

  try {
    await ensureRlsRoleVerified(state.db);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Database role verification failed";
    console.error("[Dinachari] RLS/DB check failed:", message);
    const isRlsError = /Row Level Security|BYPASSRLS|SUPERUSER/i.test(message);
    next(
      new AppError(
        503,
        isRlsError ? "DB_ROLE_UNSAFE" : "DB_UNAVAILABLE",
        isRlsError
          ? message
          : "Database connection unavailable. Please verify DATABASE_URL and Neon database status."
      )
    );
    return;
  }

  state.innerApp(req, res, next);
});

app.use(errorHandler);

export default app;
