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
  const nutritionTargets: Array<Record<string, unknown>> = [];
  const habitDefs: Array<Record<string, unknown>> = [];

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
          existing = {
            id: crypto.randomUUID(),
            ...args.create,
            createdAt: new Date(),
          };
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
          if (rlsCtx.userId !== args.where.userId) {
            throw new Error("RLS violation on user_profiles");
          }
          let existing = profiles.find((p) => p.userId === args.where.userId);
          if (existing) {
            Object.assign(existing, args.update, { updatedAt: new Date() });
            return existing;
          }
          existing = {
            id: crypto.randomUUID(),
            dateOfBirth: null,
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
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          profiles.push(existing);
          return existing;
        },
        async findUnique(args: { where: { userId: string } }) {
          const row = profiles.find((p) => p.userId === args.where.userId);
          if (!row || row.userId !== rlsCtx.userId) return null;
          return row;
        },
      },
      session: {
        async create(args: { data: Record<string, unknown> }) {
          if (rlsCtx.userId !== args.data.userId) {
            throw new Error("RLS violation on sessions");
          }
          const row = { id: crypto.randomUUID(), ...args.data, createdAt: new Date() };
          sessions.push(row);
          return row;
        },
        async findUnique(args: { where: { tokenHash: string }; include?: { user?: boolean } }) {
          const row = sessions.find((s) => s.tokenHash === args.where.tokenHash);
          if (!row) return null;
          if (row.userId !== rlsCtx.userId && row.tokenHash !== rlsCtx.tokenHash) {
            return null;
          }
          const user = users.find((u) => u.id === row.userId);
          return args.include?.user ? { ...row, user } : row;
        },
      },
      bodyMetric: {
        async create(args: { data: Record<string, unknown> }) {
          if (rlsCtx.userId !== args.data.userId) {
            throw new Error("RLS violation on body_metrics");
          }
          const row = { id: crypto.randomUUID(), ...args.data, createdAt: new Date() };
          bodyMetrics.push(row);
          return row;
        },
        async findFirst(args: { where: { userId: string } }) {
          return bodyMetrics.find(
            (m) => m.userId === args.where.userId && m.userId === rlsCtx.userId
          ) ?? null;
        },
      },
      nutritionTarget: {
        async create(args: { data: Record<string, unknown> }) {
          if (rlsCtx.userId !== args.data.userId) {
            throw new Error("RLS violation on nutrition_targets");
          }
          const row = { id: crypto.randomUUID(), ...args.data, createdAt: new Date() };
          nutritionTargets.push(row);
          return row;
        },
        async findMany(args: { where: { userId: string } }) {
          return nutritionTargets
            .filter((t) => t.userId === args.where.userId && t.userId === rlsCtx.userId)
            .sort((a, b) => {
              const effDiff =
                (b.effectiveFrom as Date).getTime() - (a.effectiveFrom as Date).getTime();
              if (effDiff !== 0) return effDiff;
              return (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime();
            });
        },
      },
      habitDefinition: {
        async findMany(args: { where: { userId: string } }) {
          return habitDefs.filter(
            (d) => d.userId === args.where.userId && d.userId === rlsCtx.userId
          );
        },
        async createMany(args: { data: Array<Record<string, unknown>> }) {
          let count = 0;
          for (const item of args.data) {
            if (rlsCtx.userId !== item.userId) {
              throw new Error("RLS violation on habit_definitions");
            }
            if (!habitDefs.some((d) => d.userId === item.userId && d.key === item.key)) {
              habitDefs.push({ id: crypto.randomUUID(), ...item, createdAt: new Date() });
              count += 1;
            }
          }
          return { count };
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

describe("Onboarding & targets API", () => {
  const validOnboarding = {
    dateOfBirth: "2005-05-01",
    sexForEquations: "MALE",
    heightCm: 180,
    weightKg: 56,
    activityLevel: "LIGHT",
    goalDirection: "GAIN",
    goals: ["BUILD_MUSCLE", "CONSISTENT_ROUTINE"],
    dietType: "VEGETARIAN",
    allergies: ["peanuts"],
    foodsAvoided: ["raw sprouts"],
    monthlyFoodBudgetInr: 4500,
    livesInHostelOrPg: true,
    hasFridge: false,
    hasKettleOrCooking: true,
    specialisedNeedsFlag: false,
  };

  it("completes onboarding idempotently, versions targets, and isolates users", async () => {
    const db = createMockDb();
    const oidc = createMockOidc({
      "code-a": { sub: "sub-a", email: "alice@example.com", name: "Alice" },
      "code-b": { sub: "sub-b", email: "bob@example.com", name: "Bob" },
    });
    const app = createApp({ env: testEnv, db, oidc });

    const { agent: alice, csrfToken: aliceCsrf } = await signInAs(app, "code-a");
    const { agent: bob } = await signInAs(app, "code-b");

    // CSRF required on POST /api/onboarding
    const noCsrf = await alice.post("/api/onboarding").send(validOnboarding);
    expect(noCsrf.status).toBe(403);

    // First onboarding submission
    const first = await alice
      .post("/api/onboarding")
      .set("X-CSRF-Token", aliceCsrf)
      .send(validOnboarding);

    expect(first.status).toBe(200);
    expect(first.body.idempotentReplay).toBe(false);
    expect(first.body.profile.onboardingCompletedAt).toBeTruthy();
    expect(first.body.assessment.bmi.bmi).toBe(17.28);
    expect(first.body.assessment.bmr.value).toBe(1585);
    expect(first.body.assessment.tdee.value).toBe(2179);
    expect(first.body.targets.length).toBe(7);

    // Repeat onboarding submission is idempotent (no duplicate targets)
    const second = await alice
      .post("/api/onboarding")
      .set("X-CSRF-Token", aliceCsrf)
      .send(validOnboarding);

    expect(second.status).toBe(200);
    expect(second.body.idempotentReplay).toBe(true);
    expect(second.body.targets.length).toBe(7);

    // Extended GET /api/profile returns onboarding fields
    const profileRes = await alice.get("/api/profile");
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.profile.livesInHostelOrPg).toBe(true);
    expect(profileRes.body.profile.dietType).toBe("VEGETARIAN");

    // PUT /api/targets/KCAL inserts a new USER_SET version without overwriting history
    const putRes = await alice
      .put("/api/targets/KCAL")
      .set("X-CSRF-Token", aliceCsrf)
      .send({ value: 2550, note: "Adjusted after 1 week" });

    expect(putRes.status).toBe(201);
    expect(putRes.body.target.origin).toBe("USER_SET");
    expect(putRes.body.target.value).toBe(2550);

    const targetsRes = await alice.get("/api/targets");
    expect(targetsRes.status).toBe(200);
    expect(targetsRes.body.current.KCAL.value).toBe(2550);
    expect(targetsRes.body.history.KCAL.length).toBe(2);

    // Bob cannot see Alice's targets
    const bobTargets = await bob.get("/api/targets");
    expect(bobTargets.status).toBe(200);
    expect(bobTargets.body.current).toEqual({});
    expect(bobTargets.body.history).toEqual({});
  });
});
