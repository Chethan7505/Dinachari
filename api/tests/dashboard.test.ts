import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { getLocalDateString } from "../src/domain/habits.js";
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
  const profiles: Array<Record<string, unknown>> = [];
  const sessions: Array<Record<string, unknown>> = [];
  const habitDefs: Array<Record<string, unknown>> = [];
  const habitLogs: Array<Record<string, unknown>> = [];
  const hydrationEntries: Array<Record<string, unknown>> = [];
  const nutritionTargets: Array<Record<string, unknown>> = [];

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
        async upsert(args: {
          where: { userId: string };
          update: Record<string, unknown>;
          create: Record<string, unknown>;
        }) {
          if (rlsCtx.userId !== args.where.userId) throw new Error("RLS violation");
          let existing = profiles.find((p) => p.userId === args.where.userId);
          if (existing) {
            Object.assign(existing, args.update);
            return existing;
          }
          existing = { id: crypto.randomUUID(), timezone: "Asia/Kolkata", ...args.create };
          profiles.push(existing);
          return existing;
        },
        async findUnique(args: { where: { userId: string } }) {
          const row = profiles.find((p) => p.userId === args.where.userId);
          return row && row.userId === rlsCtx.userId ? row : null;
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
      nutritionTarget: {
        async findMany(args: { where: { userId: string; key?: string } }) {
          return nutritionTargets.filter(
            (t) =>
              t.userId === args.where.userId &&
              t.userId === rlsCtx.userId &&
              (!args.where.key || t.key === args.where.key)
          );
        },
      },
      habitDefinition: {
        async findMany(args: { where: { userId: string } }) {
          return habitDefs
            .filter((d) => d.userId === args.where.userId && d.userId === rlsCtx.userId)
            .sort((a, b) => (a.sortOrder as number) - (b.sortOrder as number));
        },
        async createMany(args: { data: Array<Record<string, unknown>> }) {
          let count = 0;
          for (const item of args.data) {
            if (rlsCtx.userId !== item.userId) throw new Error("RLS violation");
            const exists = habitDefs.some(
              (d) => d.userId === item.userId && d.key === item.key
            );
            if (!exists) {
              habitDefs.push({ id: crypto.randomUUID(), ...item, createdAt: new Date() });
              count += 1;
            }
          }
          return { count };
        },
      },
      habitLog: {
        async findUnique(args: {
          where: { userId_clientRequestId: { userId: string; clientRequestId: string } };
        }) {
          const { userId, clientRequestId } = args.where.userId_clientRequestId;
          return (
            habitLogs.find(
              (l) =>
                l.userId === userId &&
                l.userId === rlsCtx.userId &&
                l.clientRequestId === clientRequestId
            ) ?? null
          );
        },
        async findMany(args: {
          where: { userId: string; logDate: { gte: Date; lte: Date } };
        }) {
          return habitLogs.filter(
            (l) =>
              l.userId === args.where.userId &&
              l.userId === rlsCtx.userId &&
              (l.logDate as Date).getTime() >= args.where.logDate.gte.getTime() &&
              (l.logDate as Date).getTime() <= args.where.logDate.lte.getTime()
          );
        },
        async create(args: { data: Record<string, unknown> }) {
          if (rlsCtx.userId !== args.data.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), ...args.data, createdAt: new Date() };
          habitLogs.push(row);
          return row;
        },
        async deleteMany(args: { where: { id: string; userId: string } }) {
          if (rlsCtx.userId !== args.where.userId) return { count: 0 };
          const idx = habitLogs.findIndex(
            (l) => l.id === args.where.id && l.userId === args.where.userId
          );
          if (idx >= 0) {
            habitLogs.splice(idx, 1);
            return { count: 1 };
          }
          return { count: 0 };
        },
      },
      hydrationEntry: {
        async findUnique(args: {
          where: { userId_clientRequestId: { userId: string; clientRequestId: string } };
        }) {
          const { userId, clientRequestId } = args.where.userId_clientRequestId;
          return (
            hydrationEntries.find(
              (e) =>
                e.userId === userId &&
                e.userId === rlsCtx.userId &&
                e.clientRequestId === clientRequestId
            ) ?? null
          );
        },
        async findMany(args: { where: { userId: string; logDate: Date } }) {
          return hydrationEntries.filter(
            (e) =>
              e.userId === args.where.userId &&
              e.userId === rlsCtx.userId &&
              (e.logDate as Date).getTime() === args.where.logDate.getTime()
          );
        },
        async create(args: { data: Record<string, unknown> }) {
          if (rlsCtx.userId !== args.data.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), ...args.data, createdAt: new Date() };
          hydrationEntries.push(row);
          return row;
        },
        async deleteMany(args: { where: { id: string; userId: string } }) {
          if (rlsCtx.userId !== args.where.userId) return { count: 0 };
          const idx = hydrationEntries.findIndex(
            (e) => e.id === args.where.id && e.userId === args.where.userId
          );
          if (idx >= 0) {
            hydrationEntries.splice(idx, 1);
            return { count: 1 };
          }
          return { count: 0 };
        },
      },
    };
  }

  return buildClient({}) as unknown as PrismaClient;
}

function createMockOidc(claimsByCode: Record<string, GoogleUserClaims>): OidcProvider {
  return {
    buildAuthUrl({ clientId, redirectUri, state, nonce, codeChallenge }) {
      const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("state", state);
      url.searchParams.set("nonce", nonce);
      url.searchParams.set("code_challenge", codeChallenge);
      return url.toString();
    },
    async exchangeCodeAndVerifyIdToken({ code }) {
      return claimsByCode[code]!;
    },
  };
}

async function signInAs(app: ReturnType<typeof createApp>, code: string) {
  const agent = request.agent(app);
  const startRes = await agent.get("/api/auth/google");
  const state = new URL(startRes.headers.location!).searchParams.get("state");
  const cbRes = await agent.get("/api/auth/google/callback").query({ code, state });
  const setCookies = cbRes.headers["set-cookie"] as unknown as string[];
  const csrfCookie = setCookies.find((c) => c.startsWith("dinachari_csrf="))!;
  const csrfToken = csrfCookie.split(";")[0]!.split("=")[1]!;
  return { agent, csrfToken };
}

describe("Dashboard, habits, and hydration API", () => {
  it("supports idempotent habit & hydration logging, undo, date validation, and user isolation", async () => {
    const db = createMockDb();
    const oidc = createMockOidc({
      "code-a": { sub: "sub-a", email: "alice@example.com", name: "Alice" },
      "code-b": { sub: "sub-b", email: "bob@example.com", name: "Bob" },
    });
    const app = createApp({ env: testEnv, db, oidc });

    const { agent: alice, csrfToken: aliceCsrf } = await signInAs(app, "code-a");
    const { agent: bob, csrfToken: bobCsrf } = await signInAs(app, "code-b");

    const todayIst = getLocalDateString(new Date(), "Asia/Kolkata");

    // 1. Initial dashboard seeds defaults lazily
    const dash1 = await alice.get(`/api/dashboard?date=${todayIst}`);
    expect(dash1.status).toBe(200);
    expect(dash1.body.daily.totalCount).toBe(6);
    expect(dash1.body.daily.doneCount).toBe(0);
    expect(dash1.body.weekly.habits.length).toBe(5);
    expect(dash1.body.sevenDayGrid.dates.length).toBe(7);

    // 2. Fruits needs 2 servings; duplicate clientRequestId is idempotent
    const fruitLog1 = await alice
      .post("/api/habits/fruits/log")
      .set("X-CSRF-Token", aliceCsrf)
      .send({ quantity: 1, date: todayIst, clientRequestId: "req-fruit-1" });
    expect(fruitLog1.status).toBe(201);

    const fruitReplay = await alice
      .post("/api/habits/fruits/log")
      .set("X-CSRF-Token", aliceCsrf)
      .send({ quantity: 1, date: todayIst, clientRequestId: "req-fruit-1" });
    expect(fruitReplay.status).toBe(200);
    expect(fruitReplay.body.idempotentReplay).toBe(true);

    const dashMid = await alice.get(`/api/dashboard?date=${todayIst}`);
    const fruitsMid = dashMid.body.daily.habits.find((h: { key: string }) => h.key === "fruits");
    expect(fruitsMid.loggedQuantity).toBe(1);
    expect(fruitsMid.done).toBe(false);

    const fruitLog2 = await alice
      .post("/api/habits/fruits/log")
      .set("X-CSRF-Token", aliceCsrf)
      .send({ quantity: 1, date: todayIst, clientRequestId: "req-fruit-2" });
    expect(fruitLog2.status).toBe(201);

    const dashDone = await alice.get(`/api/dashboard?date=${todayIst}`);
    const fruitsDone = dashDone.body.daily.habits.find((h: { key: string }) => h.key === "fruits");
    expect(fruitsDone.done).toBe(true);

    // 3. Hydration logging + idempotency
    const water1 = await alice
      .post("/api/hydration")
      .set("X-CSRF-Token", aliceCsrf)
      .send({ amountMl: 250, date: todayIst, clientRequestId: "req-water-1" });
    expect(water1.status).toBe(201);

    const waterReplay = await alice
      .post("/api/hydration")
      .set("X-CSRF-Token", aliceCsrf)
      .send({ amountMl: 250, date: todayIst, clientRequestId: "req-water-1" });
    expect(waterReplay.status).toBe(200);

    // 4. Bob cannot see or delete Alice's habit log or hydration entry
    const bobDash = await bob.get(`/api/dashboard?date=${todayIst}`);
    expect(bobDash.body.daily.doneCount).toBe(0);
    expect(bobDash.body.hydration.totalMl).toBe(0);

    const bobDeleteHabit = await bob
      .delete(`/api/habits/logs/${fruitLog1.body.log.id}`)
      .set("X-CSRF-Token", bobCsrf);
    expect(bobDeleteHabit.status).toBe(404);

    const bobDeleteWater = await bob
      .delete(`/api/hydration/${water1.body.entry.id}`)
      .set("X-CSRF-Token", bobCsrf);
    expect(bobDeleteWater.status).toBe(404);

    // 5. Alice can undo her own logs
    const undoWater = await alice
      .delete(`/api/hydration/${water1.body.entry.id}`)
      .set("X-CSRF-Token", aliceCsrf);
    expect(undoWater.status).toBe(200);

    // 6. Reject future dates
    const futureRes = await alice.get("/api/dashboard?date=2099-01-01");
    expect(futureRes.status).toBe(400);
    expect(futureRes.body.error.code).toBe("FUTURE_DATE");
  });
});
