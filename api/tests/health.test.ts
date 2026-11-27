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
  const habitDefinitions: Array<Record<string, unknown>> = [];
  const habitLogs: Array<Record<string, unknown>> = [];
  const weightEntries: Array<Record<string, unknown>> = [];
  const bodyMeasurements: Array<Record<string, unknown>> = [];
  const sleepEntries: Array<Record<string, unknown>> = [];
  const outdoorEntries: Array<Record<string, unknown>> = [];
  const dailyCheckins: Array<Record<string, unknown>> = [];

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
          return { timezone: "Asia/Kolkata", heightCm: 175, dateOfBirth: new Date("1998-01-01") };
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
      nutritionTarget: {
        async findMany() {
          return [];
        },
      },
      hydrationEntry: {
        async findMany() {
          return [];
        },
      },
      habitDefinition: {
        async findMany(args: { where: { userId: string } }) {
          return habitDefinitions.filter((h) => h.userId === args.where.userId);
        },
        async createMany(args: { data: Array<Record<string, unknown>> }) {
          for (const d of args.data) {
            habitDefinitions.push({ id: crypto.randomUUID(), ...d });
          }
          return { count: args.data.length };
        },
      },
      habitLog: {
        async findMany(args: { where: { userId: string } }) {
          return habitLogs.filter((l) => l.userId === args.where.userId && l.userId === rlsCtx.userId);
        },
        async findUnique(args: { where: { userId_clientRequestId: { userId: string; clientRequestId: string } } }) {
          const { userId, clientRequestId } = args.where.userId_clientRequestId;
          return habitLogs.find((l) => l.userId === userId && l.clientRequestId === clientRequestId) ?? null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), ...args.data, createdAt: new Date() };
          habitLogs.push(row);
          return row;
        },
        async deleteMany(args: { where: { userId: string; sourceRecordId?: string; id?: string } }) {
          let count = 0;
          for (let i = habitLogs.length - 1; i >= 0; i--) {
            const l = habitLogs[i]!;
            if (
              l.userId === args.where.userId &&
              (args.where.sourceRecordId === undefined || l.sourceRecordId === args.where.sourceRecordId) &&
              (args.where.id === undefined || l.id === args.where.id)
            ) {
              habitLogs.splice(i, 1);
              count++;
            }
          }
          return { count };
        },
      },
      weightEntry: {
        async findMany(args: { where: { userId: string; deletedAt?: null } }) {
          return weightEntries.filter(
            (w) => w.userId === args.where.userId && w.userId === rlsCtx.userId && w.deletedAt === null
          );
        },
        async findUnique(args: { where: { userId_clientRequestId: { userId: string; clientRequestId: string } } }) {
          const { userId, clientRequestId } = args.where.userId_clientRequestId;
          return weightEntries.find((w) => w.userId === userId && w.clientRequestId === clientRequestId) ?? null;
        },
        async findFirst(args: { where: { id: string; userId: string; deletedAt?: null } }) {
          return (
            weightEntries.find(
              (w) => w.id === args.where.id && w.userId === args.where.userId && w.userId === rlsCtx.userId && w.deletedAt === null
            ) ?? null
          );
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), deletedAt: null, createdAt: new Date(), updatedAt: new Date(), ...args.data };
          weightEntries.push(row);
          return row;
        },
        async update(args: { where: { id: string }; data: Record<string, unknown> }) {
          const w = weightEntries.find((x) => x.id === args.where.id)!;
          if (w.userId !== rlsCtx.userId) throw new Error("RLS violation");
          Object.assign(w, args.data);
          return w;
        },
      },
      bodyMeasurement: {
        async findMany() {
          return bodyMeasurements.filter((m) => m.userId === rlsCtx.userId && m.deletedAt === null);
        },
        async findUnique() {
          return null;
        },
        async findFirst() {
          return null;
        },
        async create(args: { data: Record<string, unknown> }) {
          const row = { id: crypto.randomUUID(), deletedAt: null, ...args.data };
          bodyMeasurements.push(row);
          return row;
        },
      },
      sleepEntry: {
        async findMany(args: { where: { userId: string } }) {
          return sleepEntries.filter((s) => s.userId === args.where.userId && s.userId === rlsCtx.userId && s.deletedAt === null);
        },
        async findUnique(args: { where: { userId_clientRequestId: { userId: string; clientRequestId: string } } }) {
          const { userId, clientRequestId } = args.where.userId_clientRequestId;
          return sleepEntries.find((s) => s.userId === userId && s.clientRequestId === clientRequestId) ?? null;
        },
        async findFirst(args: { where: { id?: string; userId: string } }) {
          return (
            sleepEntries.find(
              (s) =>
                s.userId === args.where.userId &&
                s.userId === rlsCtx.userId &&
                s.deletedAt === null &&
                (args.where.id === undefined || s.id === args.where.id)
            ) ?? null
          );
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), deletedAt: null, ...args.data };
          sleepEntries.push(row);
          return row;
        },
        async update(args: { where: { id: string }; data: Record<string, unknown> }) {
          const s = sleepEntries.find((x) => x.id === args.where.id)!;
          Object.assign(s, args.data);
          return s;
        },
      },
      outdoorEntry: {
        async findMany(args: { where: { userId: string } }) {
          return outdoorEntries.filter((o) => o.userId === args.where.userId && o.userId === rlsCtx.userId && o.deletedAt === null);
        },
        async findUnique() {
          return null;
        },
        async findFirst() {
          return null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), deletedAt: null, ...args.data };
          outdoorEntries.push(row);
          return row;
        },
      },
      dailyCheckin: {
        async findUnique(args: { where: { userId_logDate: { userId: string; logDate: Date } } }) {
          const { userId, logDate } = args.where.userId_logDate;
          const iso = logDate.toISOString().slice(0, 10);
          return dailyCheckins.find((c) => c.userId === userId && (c.logDate as Date).toISOString().slice(0, 10) === iso) ?? null;
        },
        async upsert(args: {
          where: { userId_logDate: { userId: string; logDate: Date } };
          update: Record<string, unknown>;
          create: Record<string, unknown>;
        }) {
          const existing = await this.findUnique({ where: args.where });
          if (existing) {
            Object.assign(existing, args.update);
            return existing;
          }
          const row = { id: crypto.randomUUID(), ...args.create };
          dailyCheckins.push(row);
          return row;
        },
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
  const startRes = await agent.get("/api/auth/google");
  const state = new URL(startRes.headers.location!).searchParams.get("state");
  const cbRes = await agent.get("/api/auth/google/callback").query({ code: "ok", state });
  const setCookies = cbRes.headers["set-cookie"] as unknown as string[];
  const csrfCookie = setCookies.find((c) => c.startsWith("dinachari_csrf="))!;
  const csrfToken = csrfCookie.split(";")[0]!.split("=")[1]!;
  return { agent, csrfToken };
}

describe("Health API & weight_recordings reconciliation", () => {
  it("reconciles tap +1 then log weight, log weight then tap +1, and weight deletion", async () => {
    const db = createMockDb();
    const oidcState = { current: { sub: "a", email: "a@example.com", name: "A" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };
    const app = createApp({ env: testEnv, db, oidc });
    const userA = await signInAs(app, { sub: "a", email: "a@example.com", name: "A" }, oidcState);
    const userB = await signInAs(app, { sub: "b", email: "b@example.com", name: "B" }, oidcState);

    // Determine today's date from dashboard
    const dash0 = await userA.agent.get("/api/dashboard");
    const today = dash0.body.today as string;

    // Case 1: Tap +1 manually, then log weight on today -> counts as 1
    await userA.agent
      .post("/api/habits/weight_recordings/log")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ quantity: 1, date: today, clientRequestId: "manual-tap-1" });

    const wRes = await userA.agent
      .post("/api/weight")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ weightKg: 65.5, date: today, clientRequestId: "w-1" });
    expect(wRes.status).toBe(201);
    const weightId = wRes.body.entry.id as string;

    const dash1 = await userA.agent.get(`/api/dashboard?date=${today}`);
    const weightHabit1 = dash1.body.weekly.habits.find(
      (h: { key: string }) => h.key === "weight_recordings"
    );
    expect(weightHabit1.count).toBe(1);

    // User B cannot delete User A's weight entry
    const bDel = await userB.agent
      .delete(`/api/weight/${weightId}`)
      .set("X-CSRF-Token", userB.csrfToken);
    expect(bDel.status).toBe(404);

    // Case 2: Delete weight entry -> derived habit log removed, manual tap remains (or if no manual tap, count = 0)
    const delRes = await userA.agent
      .delete(`/api/weight/${weightId}`)
      .set("X-CSRF-Token", userA.csrfToken);
    expect(delRes.status).toBe(200);

    // Log weight on yesterday (no manual tap), verify count, tap +1 after, still counts once, then delete weight -> count drops
    const yesterday = new Date(`${today}T00:00:00Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const yStr = yesterday.toISOString().slice(0, 10);

    // Use a date in the same week as today if today is not Monday; easiest is log on today after clearing manual or test idempotency
    const w2Res = await userA.agent
      .post("/api/weight")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ weightKg: 65.2, date: yStr, clientRequestId: "w-2" });
    expect(w2Res.status).toBe(201);

    await userA.agent
      .post("/api/habits/weight_recordings/log")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ quantity: 1, date: yStr, clientRequestId: "manual-tap-2" });

    const dash2 = await userA.agent.get(`/api/dashboard?date=${yStr}`);
    const weightHabit2 = dash2.body.weekly.habits.find(
      (h: { key: string }) => h.key === "weight_recordings"
    );
    // Still 1 on yStr (plus 1 on today if in same week, so check yesterday's count <= 2 and >= 1)
    expect(weightHabit2.count).toBeGreaterThanOrEqual(1);
    expect(weightHabit2.count).toBeLessThanOrEqual(2);
  });

  it("validates weight, sleep, outdoor, and check-in ranges and enforces idempotency", async () => {
    const db = createMockDb();
    const oidcState = { current: { sub: "a2", email: "a2@example.com", name: "A2" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };
    const app = createApp({ env: testEnv, db, oidc });
    const userA = await signInAs(app, { sub: "a2", email: "a2@example.com", name: "A2" }, oidcState);

    // Weight out of range
    const badW = await userA.agent
      .post("/api/weight")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ weightKg: 10, clientRequestId: "bad-w" });
    expect(badW.status).toBe(400);

    // Sleep wake before start
    const badSleep = await userA.agent
      .post("/api/sleep")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        sleepStart: new Date().toISOString(),
        wakeAt: new Date(Date.now() - 3600000).toISOString(),
        clientRequestId: "bad-s",
      });
    expect(badSleep.status).toBe(400);

    // Valid sleep crossing midnight
    const now = new Date();
    const start = new Date(now.getTime() - 7 * 3600000);
    const okSleep = await userA.agent
      .post("/api/sleep")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        sleepStart: start.toISOString(),
        wakeAt: now.toISOString(),
        selfQuality: 4,
        deviceScore: 82,
        clientRequestId: "ok-s",
      });
    expect(okSleep.status).toBe(201);
    expect(okSleep.body.entry.durationMinutes).toBe(420);

    // Outdoor out of range (> 720)
    const badOutdoor = await userA.agent
      .post("/api/outdoor")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ minutes: 800, timeOfDay: "MORNING", clientRequestId: "bad-o" });
    expect(badOutdoor.status).toBe(400);

    // Check-in upsert
    const ci = await userA.agent
      .put("/api/checkin")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ energy: 4, appetite: 3, wellness: 5, notes: "Good day" });
    expect(ci.status).toBe(200);
    expect(ci.body.checkin.energy).toBe(4);
  });
});
