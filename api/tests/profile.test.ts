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
  const profiles: Array<Record<string, unknown>> = [];
  const sessions: Array<Record<string, unknown>> = [];
  const bodyMetrics: Array<Record<string, unknown>> = [];
  const weightEntries: Array<Record<string, unknown>> = [];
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
        async update(args: { where: { id: string }; data: Record<string, unknown> }) {
          const existing = users.find((u) => u.id === args.where.id);
          if (!existing) throw new Error("User not found");
          Object.assign(existing, args.data);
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
          existing = {
            id: crypto.randomUUID(),
            dateOfBirth: null,
            timezone: "Asia/Kolkata",
            country: "IN",
            genderIdentity: null,
            sexForEquations: null,
            heightCm: null,
            activityLevel: null,
            goalDirection: null,
            goals: [],
            dietType: null,
            allergies: [],
            foodsAvoided: [],
            monthlyFoodBudgetInr: null,
            livesInHostelOrPg: null,
            hasFridge: null,
            hasKettleOrCooking: null,
            specialisedNeedsFlag: false,
            onboardingCompletedAt: null,
            ...args.create,
          };
          profiles.push(existing);
          return existing;
        },
        async findUnique(args: { where: { userId: string } }) {
          const row = profiles.find((p) => p.userId === args.where.userId);
          return row && row.userId === rlsCtx.userId ? row : null;
        },
        async update(args: { where: { userId: string }; data: Record<string, unknown> }) {
          if (rlsCtx.userId !== args.where.userId) throw new Error("RLS violation");
          const row = profiles.find((p) => p.userId === args.where.userId);
          if (!row) throw new Error("Profile not found");
          Object.assign(row, args.data);
          return row;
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
      bodyMetric: {
        async create(args: { data: Record<string, unknown> }) {
          if (rlsCtx.userId !== args.data.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), recordedAt: new Date(), ...args.data };
          bodyMetrics.push(row);
          return row;
        },
        async findFirst(args: { where: { userId: string } }) {
          const matches = bodyMetrics
            .filter((m) => m.userId === args.where.userId && m.userId === rlsCtx.userId)
            .sort(
              (a, b) =>
                (b.recordedAt as Date).getTime() - (a.recordedAt as Date).getTime()
            );
          return matches[0] ?? null;
        },
      },
      weightEntry: {
        async findUnique(args: {
          where: { userId_clientRequestId?: { userId: string; clientRequestId: string } };
        }) {
          const key = args.where.userId_clientRequestId;
          if (!key) return null;
          return (
            weightEntries.find(
              (w) =>
                w.userId === key.userId &&
                w.userId === rlsCtx.userId &&
                w.clientRequestId === key.clientRequestId
            ) ?? null
          );
        },
        async findFirst(args: { where: { userId: string; deletedAt?: null } }) {
          const matches = weightEntries
            .filter(
              (w) =>
                w.userId === args.where.userId &&
                w.userId === rlsCtx.userId &&
                w.deletedAt === null
            )
            .sort(
              (a, b) =>
                (b.measuredAt as Date).getTime() - (a.measuredAt as Date).getTime()
            );
          return matches[0] ?? null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (rlsCtx.userId !== args.data.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), deletedAt: null, ...args.data };
          weightEntries.push(row);
          return row;
        },
      },
      bodyMeasurement: {
        async findUnique() {
          return null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (rlsCtx.userId !== args.data.userId) throw new Error("RLS violation");
          return { id: crypto.randomUUID(), deletedAt: null, ...args.data };
        },
      },
      nutritionTarget: {
        async create(args: { data: Record<string, unknown> }) {
          if (rlsCtx.userId !== args.data.userId) throw new Error("RLS violation");
          const row = {
            id: crypto.randomUUID(),
            effectiveFrom: new Date(),
            createdAt: new Date(),
            ...args.data,
          };
          nutritionTargets.push(row);
          return row;
        },
        async findMany(args: { where: { userId: string } }) {
          return nutritionTargets
            .filter((t) => t.userId === args.where.userId && t.userId === rlsCtx.userId)
            .sort((a, b) => {
              const eff =
                (b.effectiveFrom as Date).getTime() - (a.effectiveFrom as Date).getTime();
              if (eff !== 0) return eff;
              return (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime();
            });
        },
      },
      habitDefinition: {
        async findMany() {
          return [];
        },
        async create(args: { data: Record<string, unknown> }) {
          return { id: crypto.randomUUID(), ...args.data };
        },
        async createMany(args: { data: Array<Record<string, unknown>> }) {
          return { count: args.data.length };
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

describe("Profile API (GET/PATCH /api/profile)", () => {
  it("enforces auth & CSRF, updates profile fields, and recalculates non-USER_SET targets", async () => {
    const db = createMockDb();
    const oidc = createMockOidc({
      "code-a": { sub: "sub-a", email: "alice@example.com", name: "Alice" },
      "code-b": { sub: "sub-b", email: "bob@example.com", name: "Bob" },
    });
    const app = createApp({ env: testEnv, db, oidc });

    // Unauthenticated rejected
    const unauth = await request(app).get("/api/profile");
    expect(unauth.status).toBe(401);

    const { agent: alice, csrfToken: aliceCsrf } = await signInAs(app, "code-a");
    const { agent: bob } = await signInAs(app, "code-b");

    // Complete onboarding first so Alice has calculated targets & weight
    const onboard = await alice
      .post("/api/onboarding")
      .set("X-CSRF-Token", aliceCsrf)
      .send({
        displayName: "Alice K",
        dateOfBirth: "2002-05-15",
        timezone: "Asia/Kolkata",
        country: "IN",
        sexForEquations: "MALE",
        heightCm: 175,
        weightKg: 60,
        activityLevel: "LIGHT",
        goalDirection: "GAIN",
        goals: ["BUILD_MUSCLE"],
        dietType: "EGGETARIAN",
        allergies: [],
        foodsAvoided: [],
        monthlyFoodBudgetInr: 4000,
        livesInHostelOrPg: true,
        hasFridge: false,
        hasKettleOrCooking: true,
        specialisedNeedsFlag: false,
      });
    expect(onboard.status).toBe(200);

    // Override PROTEIN_G as USER_SET
    const overrideRes = await alice
      .put("/api/targets/PROTEIN_G")
      .set("X-CSRF-Token", aliceCsrf)
      .send({ value: 95, unit: "g", note: "Personal protein goal" });
    expect(overrideRes.status).toBe(201);

    // PATCH without CSRF is rejected
    const noCsrf = await alice
      .patch("/api/profile")
      .send({ monthlyFoodBudgetInr: 5500 });
    expect(noCsrf.status).toBe(403);

    // PATCH with CSRF updates profile + displayName + recalculates targets while preserving USER_SET PROTEIN_G
    const patchRes = await alice
      .patch("/api/profile")
      .set("X-CSRF-Token", aliceCsrf)
      .send({
        displayName: "Alice Updated",
        activityLevel: "MODERATE",
        monthlyFoodBudgetInr: 5500,
        hasFridge: true,
        recalculateTargets: true,
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.displayName).toBe("Alice Updated");
    expect(patchRes.body.profile.activityLevel).toBe("MODERATE");
    expect(patchRes.body.profile.monthlyFoodBudgetInr).toBe(5500);
    expect(patchRes.body.profile.hasFridge).toBe(true);
    expect(patchRes.body.recalculation.skippedUserSetKeys).toContain("PROTEIN_G");
    expect(patchRes.body.recalculation.updatedTargetKeys).toContain("KCAL");

    // Verify PROTEIN_G stayed at 95 (USER_SET)
    const targetsRes = await alice.get("/api/targets");
    expect(targetsRes.status).toBe(200);
    const proteinTarget = targetsRes.body.current.PROTEIN_G;
    expect(proteinTarget.value).toBe(95);
    expect(proteinTarget.origin).toBe("USER_SET");

    // Bob's profile stays isolated
    const bobProfile = await bob.get("/api/profile");
    expect(bobProfile.status).toBe(200);
    expect(bobProfile.body.profile.monthlyFoodBudgetInr).toBeNull();
  });
});
