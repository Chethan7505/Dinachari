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
  const habitLogs: Array<Record<string, unknown>> = [];
  const expenses: Array<Record<string, unknown>> = [];

  function buildClient(rlsCtx: { userId?: string; tokenHash?: string }) {
    return {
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
      },
      userProfile: {
        async findUnique() {
          return { timezone: "Asia/Kolkata", monthlyFoodBudgetInr: 6000 };
        },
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
          return args.include?.user ? { ...row, user } : row;
        },
      },
      habitDefinition: {
        async findMany() {
          return [
            { key: "protein", label: "Protein", kind: "DAILY", targetCount: null },
            { key: "strength_training", label: "Strength training", kind: "WEEKLY", targetCount: 3 },
          ];
        },
      },
      habitLog: {
        async findMany(args: { where: { userId: string } }) {
          return habitLogs.filter(
            (l) => l.userId === args.where.userId && l.userId === rlsCtx.userId
          );
        },
      },
      hydrationEntry: {
        async findMany() {
          return [];
        },
      },
      nutritionTarget: {
        async findMany() {
          return [
            { key: "WATER_ML", value: 2500 },
            { key: "PROTEIN_G", value: 80 },
          ];
        },
      },
      meal: {
        async findMany() {
          return [];
        },
      },
      weightEntry: {
        async findMany() {
          return [];
        },
      },
      sleepEntry: {
        async findMany() {
          return [];
        },
      },
      outdoorEntry: {
        async findMany() {
          return [];
        },
      },
      dailyCheckin: {
        async findMany() {
          return [];
        },
      },
      supplementIntake: {
        async findMany() {
          return [];
        },
      },
      workoutSession: {
        async findMany() {
          return [];
        },
      },
      expenseEntry: {
        async findMany(args: { where: { userId: string } }) {
          return expenses.filter(
            (e) => e.userId === args.where.userId && e.userId === rlsCtx.userId
          );
        },
      },
      inventoryLedgerEntry: {
        async findMany() {
          return [];
        },
      },
      __seedForUser(userId: string) {
        habitLogs.push({
          userId,
          habitKey: "protein",
          logDate: new Date("2026-11-23T00:00:00.000Z"),
        });
        expenses.push({
          userId,
          logDate: new Date("2026-11-23T00:00:00.000Z"),
          amountInr: 750,
          category: "GROCERIES",
        });
      },
    };
  }

  return buildClient({}) as unknown as PrismaClient & { __seedForUser: (id: string) => void };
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
  await agent.get("/api/auth/google/callback").query({ code: "ok", state });
  const me = await agent.get("/api/auth/me");
  return { agent, userId: me.body.user.id as string };
}

describe("Analytics API routes", () => {
  it("validates query params, returns weekly/monthly/export reports, and enforces user isolation", async () => {
    const db = createMockDb() as PrismaClient & { __seedForUser: (id: string) => void };
    const oidcState = { current: { sub: "u1", email: "u1@example.com", name: "User 1" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };
    const app = createApp({ env: testEnv, db, oidc });

    const userA = await signInAs(app, { sub: "u1", email: "u1@example.com", name: "User 1" }, oidcState);
    const userB = await signInAs(app, { sub: "u2", email: "u2@example.com", name: "User 2" }, oidcState);

    // Seed data only for User A
    (db as unknown as { __seedForUser: (id: string) => void }).__seedForUser(userA.userId);

    // Validation checks
    expect((await userA.agent.get("/api/analytics/weekly?weekStart=bad-date")).status).toBe(400);
    expect((await userA.agent.get("/api/analytics/weekly?weekStart=2099-01-01")).status).toBe(400);
    expect((await userA.agent.get("/api/analytics/monthly?month=2026-13")).status).toBe(400);
    expect((await userA.agent.get("/api/analytics/monthly?month=2099-01")).status).toBe(400);
    expect((await userA.agent.get("/api/analytics/export?period=yearly&date=2026")).status).toBe(400);

    // User A weekly report
    const weekA = await userA.agent.get("/api/analytics/weekly?weekStart=2026-11-23");
    expect(weekA.status).toBe(200);
    expect(weekA.body.current.period).toBe("weekly");
    expect(weekA.body.current.habitsAndHydration.dailyHabits[0].daysCompleted).toBe(1);
    expect(weekA.body.current.expensesAndInventory.totalSpentInr).toBe(750);
    expect(weekA.body.current.nutritionAndMeals.isEstimate).toBe(true);

    // User A monthly report
    const monthA = await userA.agent.get("/api/analytics/monthly?month=2026-11");
    expect(monthA.status).toBe(200);
    expect(monthA.body.current.period).toBe("monthly");
    expect(monthA.body.current.expensesAndInventory.monthlyBudgetInr).toBe(6000);
    expect(monthA.body.current.expensesAndInventory.remainingInr).toBe(5250);

    // Export endpoint
    const expA = await userA.agent.get("/api/analytics/export?period=monthly&date=2026-11");
    expect(expA.status).toBe(200);
    expect(expA.body.disclaimer).toContain("Not medical advice");
    expect(expA.body.current.expensesAndInventory.totalSpentInr).toBe(750);

    // User B sees zero of User A's habits or expenses
    const weekB = await userB.agent.get("/api/analytics/weekly?weekStart=2026-11-23");
    expect(weekB.status).toBe(200);
    expect(weekB.body.current.habitsAndHydration.dailyHabits[0].daysCompleted).toBe(0);
    expect(weekB.body.current.expensesAndInventory.totalSpentInr).toBe(0);

    const expB = await userB.agent.get("/api/analytics/export?period=weekly&date=2026-11-23");
    expect(expB.status).toBe(200);
    expect(expB.body.current.expensesAndInventory.totalSpentInr).toBe(0);
  });
});
