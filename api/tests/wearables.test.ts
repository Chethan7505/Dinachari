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
  const activities: Array<Record<string, unknown>> = [];
  const sleeps: Array<Record<string, unknown>> = [];
  const weights: Array<Record<string, unknown>> = [];
  const workouts: Array<Record<string, unknown>> = [];
  const habitLogs: Array<Record<string, unknown>> = [];
  const batches: Array<Record<string, unknown>> = [];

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
          return { timezone: "Asia/Kolkata" };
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
      dailyActivitySummary: {
        async findFirst(args: { where: { userId: string; clientRequestId?: string } }) {
          return (
            activities.find(
              (a) =>
                a.userId === args.where.userId &&
                a.userId === rlsCtx.userId &&
                (!args.where.clientRequestId || a.clientRequestId === args.where.clientRequestId)
            ) ?? null
          );
        },
        async findMany(args: { where: { userId: string } }) {
          return activities.filter(
            (a) => a.userId === args.where.userId && a.userId === rlsCtx.userId
          );
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), createdAt: new Date(), ...args.data };
          activities.push(row);
          return row;
        },
      },
      sleepEntry: {
        async findMany(args: { where: { userId: string } }) {
          return sleeps.filter(
            (s) => s.userId === args.where.userId && s.userId === rlsCtx.userId
          );
        },
        async create(args: { data: Record<string, unknown> }) {
          const row = { id: crypto.randomUUID(), ...args.data };
          sleeps.push(row);
          return row;
        },
      },
      weightEntry: {
        async findMany(args: { where: { userId: string } }) {
          return weights.filter(
            (w) => w.userId === args.where.userId && w.userId === rlsCtx.userId
          );
        },
        async create(args: { data: Record<string, unknown> }) {
          const row = { id: crypto.randomUUID(), ...args.data };
          weights.push(row);
          return row;
        },
      },
      workoutSession: {
        async findMany(args: { where: { userId: string } }) {
          return workouts.filter(
            (w) => w.userId === args.where.userId && w.userId === rlsCtx.userId
          );
        },
        async create(args: { data: Record<string, unknown> }) {
          const row = { id: crypto.randomUUID(), ...args.data };
          workouts.push(row);
          return row;
        },
      },
      habitLog: {
        async findFirst(args: { where: { userId: string; habitKey: string; logDate: Date } }) {
          const iso = args.where.logDate.toISOString().slice(0, 10);
          return (
            habitLogs.find(
              (h) =>
                h.userId === args.where.userId &&
                h.habitKey === args.where.habitKey &&
                (h.logDate as Date).toISOString().slice(0, 10) === iso
            ) ?? null
          );
        },
        async create(args: { data: Record<string, unknown> }) {
          const row = { id: crypto.randomUUID(), ...args.data };
          habitLogs.push(row);
          return row;
        },
      },
      wearableImportBatch: {
        async findMany(args: { where: { userId: string } }) {
          return batches.filter(
            (b) => b.userId === args.where.userId && b.userId === rlsCtx.userId
          );
        },
        async create(args: { data: Record<string, unknown> }) {
          const row = { id: crypto.randomUUID(), importedAt: new Date(), ...args.data };
          batches.push(row);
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
  const start = await agent.get("/api/auth/google");
  const state = new URL(start.headers.location as string).searchParams.get("state")!;
  const cb = await agent.get("/api/auth/google/callback").query({ code: "ok", state });
  const setCookies = cb.headers["set-cookie"] as unknown as string[];
  const csrfCookie = setCookies.find((c) => c.startsWith("dinachari_csrf="))!;
  const csrfToken = csrfCookie.split(";")[0]!.split("=")[1]!;
  return { agent, csrfToken };
}

describe("Wearables & Activity API routes", () => {
  it("previews without writing, confirms idempotently, protects MANUAL records, and isolates users", async () => {
    const db = createMockDb();
    const oidcState = { current: { sub: "w1", email: "w1@example.com", name: "W1" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };
    const app = createApp({ env: testEnv, db, oidc });

    const userA = await signInAs(app, { sub: "w1", email: "w1@example.com", name: "W1" }, oidcState);
    const userB = await signInAs(app, { sub: "w2", email: "w2@example.com", name: "W2" }, oidcState);

    // User A logs a MANUAL activity entry for 2026-11-26
    const manualRes = await userA.agent
      .post("/api/activity")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        date: "2026-11-26",
        steps: 6000,
        clientRequestId: "manual-act-1",
      });
    expect(manualRes.status).toBe(201);

    const payload = {
      provider: "NOISEFIT_EXPORT",
      deviceName: "NoiseFit Force Plus",
      activitySummaries: [
        { date: "2026-11-26", steps: 8500 }, // conflicts with MANUAL
        { date: "2026-11-27", steps: 9200, restingHeartRateBpm: 60 },
      ],
      weightEntries: [
        { measuredAt: "2026-11-27T02:00:00.000Z", weightKg: 65.2 },
      ],
    };

    // Preview does NOT write to DB
    const previewRes = await userA.agent
      .post("/api/wearables/import/preview")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ format: "json", payload });
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.counts).toEqual({
      received: 3,
      toCreate: 2,
      duplicates: 0,
      manualConflicts: 1,
    });

    // Activity still has only the 1 manual entry
    const actBeforeConfirm = await userA.agent.get("/api/activity");
    expect(actBeforeConfirm.body.entries).toHaveLength(1);

    // Confirm commits the 2 new records and skips the manual conflict
    const confirmRes = await userA.agent
      .post("/api/wearables/import/confirm")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ format: "json", payload });
    expect(confirmRes.status).toBe(201);
    expect(confirmRes.body.counts.toCreate).toBe(2);
    expect(confirmRes.body.counts.manualConflicts).toBe(1);

    // Re-importing same payload creates 0 duplicates
    const reimportRes = await userA.agent
      .post("/api/wearables/import/confirm")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ format: "json", payload });
    expect(reimportRes.status).toBe(201);
    expect(reimportRes.body.counts.toCreate).toBe(0);
    expect(reimportRes.body.counts.duplicates).toBe(2);
    expect(reimportRes.body.counts.manualConflicts).toBe(1);

    // User B sees zero of User A's activity or import history
    const actB = await userB.agent.get("/api/activity");
    expect(actB.body.entries).toHaveLength(0);
    const histB = await userB.agent.get("/api/wearables/history");
    expect(histB.body.batches).toHaveLength(0);
  });
});
