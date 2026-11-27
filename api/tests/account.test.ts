import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { AppEnv } from "../src/env.js";
import type { GoogleUserClaims, OidcProvider } from "../src/lib/oidc.js";

const testEnv: AppEnv = {
  NODE_ENV: "test",
  API_PORT: 3001,
  DATABASE_URL: "postgresql://user:pass@localhost:5432/dinachari",
  DIRECT_URL: "postgresql://user:pass@localhost:5432/dinachari",
  GOOGLE_CLIENT_ID: "test-client-id",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
  SESSION_SECRET: "test-session-secret-that-is-at-least-32-chars",
  APP_URL: "http://localhost:5173",
};

function createMockDb(): PrismaClient {
  const users: Array<Record<string, unknown>> = [];
  const sessions: Array<Record<string, unknown>> = [];
  const hydration: Array<Record<string, unknown>> = [];

  const emptyFindMany = async () => [];
  const emptyFindUnique = async () => null;
  const emptyDeleteMany = async () => ({ count: 0 });

  function buildClient(rlsCtx: { userId?: string; tokenHash?: string }) {
    return {
      async $queryRaw() {
        return [{ "?column?": 1 }];
      },
      async $executeRaw(strings: TemplateStringsArray, ...values: unknown[]) {
        const sql = strings.join("?");
        if (sql.includes("app.current_user_id") && typeof values[0] === "string") {
          rlsCtx.userId = values[0];
        }
        if (sql.includes("app.current_session_token_hash") && typeof values[0] === "string") {
          rlsCtx.tokenHash = values[0];
        }
        return 1;
      },
      async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
        return fn(buildClient({ ...rlsCtx }));
      },
      user: {
        async upsert(args: {
          where: { googleSub: string };
          update: Record<string, unknown>;
          create: Record<string, unknown>;
        }) {
          let existing = users.find((u) => u.googleSub === args.where.googleSub);
          if (existing) {
            Object.assign(existing, args.update);
            return existing;
          }
          existing = { id: crypto.randomUUID(), ...args.create, createdAt: new Date() };
          users.push(existing);
          return existing;
        },
        async delete(args: { where: { id: string } }) {
          const idx = users.findIndex((u) => u.id === args.where.id && u.id === rlsCtx.userId);
          if (idx === -1) throw new Error("User not found");
          const [removed] = users.splice(idx, 1);
          for (let i = sessions.length - 1; i >= 0; i--) {
            if (sessions[i]!.userId === args.where.id) sessions.splice(i, 1);
          }
          return removed;
        },
      },
      userProfile: {
        findUnique: emptyFindUnique,
        async upsert(args: { create: Record<string, unknown> }) {
          return { id: crypto.randomUUID(), ...args.create };
        },
      },
      session: {
        async create(args: { data: Record<string, unknown> }) {
          if (rlsCtx.userId !== args.data.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), ...args.data, createdAt: new Date() };
          sessions.push(row);
          return row;
        },
        async findUnique(args: { where: { tokenHash: string }; include?: { user?: boolean } }) {
          const row = sessions.find((s) => s.tokenHash === args.where.tokenHash);
          if (!row) return null;
          if (row.userId !== rlsCtx.userId && row.tokenHash !== rlsCtx.tokenHash) return null;
          const user = users.find((u) => u.id === row.userId);
          if (!user) return null;
          return args.include?.user ? { ...row, user } : row;
        },
      },
      hydrationEntry: {
        async findMany(args: { where: { userId: string } }) {
          return hydration.filter(
            (h) => h.userId === args.where.userId && h.userId === rlsCtx.userId
          );
        },
      },
      bodyMetric: { findMany: emptyFindMany },
      nutritionTarget: { findMany: emptyFindMany },
      habitDefinition: { findMany: emptyFindMany },
      habitLog: { findMany: emptyFindMany },
      food: { findMany: emptyFindMany },
      meal: { findMany: emptyFindMany, deleteMany: emptyDeleteMany },
      mealTemplate: { findMany: emptyFindMany, deleteMany: emptyDeleteMany },
      weightEntry: { findMany: emptyFindMany },
      bodyMeasurement: { findMany: emptyFindMany },
      sleepEntry: { findMany: emptyFindMany },
      outdoorEntry: { findMany: emptyFindMany },
      dailyCheckin: { findMany: emptyFindMany },
      supplement: { findMany: emptyFindMany },
      supplementSchedule: { findMany: emptyFindMany },
      supplementIntake: { findMany: emptyFindMany },
      exercise: { findMany: emptyFindMany },
      workoutSession: { findMany: emptyFindMany, deleteMany: emptyDeleteMany },
      workoutTemplate: { findMany: emptyFindMany, deleteMany: emptyDeleteMany },
      notificationPreference: { findUnique: emptyFindUnique },
      reminderSchedule: { findMany: emptyFindMany },
      dailyReview: { findMany: emptyFindMany },
      inventoryItem: { findMany: emptyFindMany },
      groceryListItem: { findMany: emptyFindMany },
      expenseEntry: { findMany: emptyFindMany },
      dailyActivitySummary: { findMany: emptyFindMany },
      wearableImportBatch: { findMany: emptyFindMany },
      aiUsageLog: { findMany: emptyFindMany },
      __seedHydration(userId: string, amountMl: number) {
        hydration.push({ id: crypto.randomUUID(), userId, amountMl });
      },
    };
  }

  return buildClient({}) as unknown as PrismaClient;
}

async function signInAs(
  app: ReturnType<typeof createApp>,
  claims: GoogleUserClaims,
  oidcState: { current: GoogleUserClaims }
) {
  oidcState.current = claims;
  const agent = request.agent(app);
  const start = await agent.get("/api/auth/google");
  const state = new URL(start.headers.location as string).searchParams.get("state")!;
  const cb = await agent.get("/api/auth/google/callback").query({ code: "ok", state });
  const setCookies = cb.headers["set-cookie"] as unknown as string[];
  const csrfCookie = setCookies.find((c) => c.startsWith("dinachari_csrf="))!;
  const csrfToken = csrfCookie.split(";")[0]!.split("=")[1]!;
  const me = await agent.get("/api/auth/me");
  return { agent, csrfToken, userId: me.body.user.id as string };
}

describe("Account Export, Deletion & Security Headers", () => {
  it("sets security headers and checks db health", async () => {
    const db = createMockDb();
    const app = createApp({ env: testEnv, db });
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.db).toBe("connected");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-frame-options"]).toBe("DENY");
    expect(res.headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(res.headers["permissions-policy"]).toContain("camera=(self)");
  });

  it("exports only current user data and deletes account only with exact DELETE confirmation", async () => {
    const db = createMockDb();
    const oidcState = { current: { sub: "acc1", email: "acc1@example.com", name: "Acc 1" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };
    const app = createApp({ env: testEnv, db, oidc });

    const userA = await signInAs(
      app,
      { sub: "acc1", email: "acc1@example.com", name: "Acc 1" },
      oidcState
    );
    const userB = await signInAs(
      app,
      { sub: "acc2", email: "acc2@example.com", name: "Acc 2" },
      oidcState
    );

    (db as unknown as { __seedHydration: (id: string, ml: number) => void }).__seedHydration(
      userA.userId,
      500
    );
    (db as unknown as { __seedHydration: (id: string, ml: number) => void }).__seedHydration(
      userB.userId,
      900
    );

    const expA = await userA.agent.get("/api/account/export");
    expect(expA.status).toBe(200);
    expect(expA.headers["content-disposition"]).toContain("attachment; filename=\"dinachari-export-");
    expect(expA.body.account.email).toBe("acc1@example.com");
    expect(expA.body.hydrationEntries).toHaveLength(1);
    expect(expA.body.hydrationEntries[0].amountMl).toBe(500);
    expect(JSON.stringify(expA.body)).not.toContain("tokenHash");

    // Wrong confirmation rejected
    const badDel = await userA.agent
      .delete("/api/account")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ confirmText: "delete" });
    expect(badDel.status).toBe(400);

    // Exact DELETE succeeds and invalidates session
    const okDel = await userA.agent
      .delete("/api/account")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ confirmText: "DELETE" });
    expect(okDel.status).toBe(200);
    expect(okDel.body.ok).toBe(true);

    const afterDel = await userA.agent.get("/api/auth/me");
    expect(afterDel.status).toBe(401);

    // User B remains unaffected
    const expB = await userB.agent.get("/api/account/export");
    expect(expB.status).toBe(200);
    expect(expB.body.hydrationEntries[0].amountMl).toBe(900);
  });
});
