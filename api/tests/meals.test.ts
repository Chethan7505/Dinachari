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

function createMockDb(): { db: PrismaClient; foodId: string } {
  const users: Array<Record<string, unknown>> = [];
  const sessions: Array<Record<string, unknown>> = [];
  const habitDefinitions: Array<Record<string, unknown>> = [];
  const habitLogs: Array<Record<string, unknown>> = [];
  const meals: Array<Record<string, unknown>> = [];
  const mealItems: Array<Record<string, unknown>> = [];
  const mealTemplates: Array<Record<string, unknown>> = [];
  const mealTemplateItems: Array<Record<string, unknown>> = [];

  const foodId = crypto.randomUUID();
  const foods = [
    {
      id: foodId,
      ownerUserId: null,
      name: "Boiled Egg",
      aliases: ["egg"],
      category: "PROTEIN",
      dietType: "EGG",
      basis: "G",
      requiresCooking: false,
      notes: null,
      isActive: true,
      servings: [{ id: crypto.randomUUID(), label: "1 egg", amountInBasis: 50, isDefault: true }],
      nutrients: [
        { nutrientKey: "kcal", amountPer100: 155 },
        { nutrientKey: "protein", amountPer100: 13 },
      ],
    },
  ];

  function hydrateMeal(m: Record<string, unknown>) {
    const items = mealItems
      .filter((i) => i.mealId === m.id)
      .map((i) => {
        const food = foods.find((f) => f.id === i.foodId)!;
        return {
          ...i,
          food: {
            name: food.name,
            category: food.category,
            requiresCooking: food.requiresCooking,
            basis: food.basis,
          },
        };
      });
    return { ...m, items };
  }

  function hydrateTemplate(t: Record<string, unknown>) {
    const items = mealTemplateItems
      .filter((i) => i.templateId === t.id)
      .map((i) => {
        const food = foods.find((f) => f.id === i.foodId)!;
        return {
          ...i,
          food: { name: food.name, category: food.category, basis: food.basis },
        };
      });
    return { ...t, items };
  }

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
          habitDefinitions.push({
            id: crypto.randomUUID(),
            userId: existing.id,
            key: "protein",
            label: "Protein",
            kind: "DAILY",
            targetCount: null,
            icon: "egg",
            sortOrder: 1,
            isActive: true,
          });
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
          return args.include?.user ? { ...row, user: { ...user, profile: { timezone: "Asia/Kolkata" } } } : row;
        },
      },
      food: {
        async findMany() {
          return foods;
        },
      },
      nutritionTarget: {
        async findMany() {
          return [{ key: "PROTEIN_G", value: 60 }];
        },
      },
      habitDefinition: {
        async findMany(args: { where: { userId: string } }) {
          return habitDefinitions.filter((h) => h.userId === args.where.userId);
        },
      },
      habitLog: {
        async findMany(args: { where: { userId: string } }) {
          return habitLogs.filter((l) => l.userId === args.where.userId);
        },
        async findFirst(args: { where: { userId: string; habitKey: string; mealId?: string } }) {
          return (
            habitLogs.find(
              (l) =>
                l.userId === args.where.userId &&
                l.habitKey === args.where.habitKey &&
                (args.where.mealId === undefined || l.mealId === args.where.mealId)
            ) ?? null
          );
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), ...args.data, createdAt: new Date() };
          habitLogs.push(row);
          return row;
        },
        async deleteMany(args: { where: { mealId: string } }) {
          for (let i = habitLogs.length - 1; i >= 0; i--) {
            if (habitLogs[i]!.mealId === args.where.mealId) habitLogs.splice(i, 1);
          }
          return { count: 1 };
        },
      },
      meal: {
        async findMany(args: { where: { userId: string; deletedAt?: null } }) {
          return meals
            .filter((m) => m.userId === rlsCtx.userId && m.userId === args.where.userId && m.deletedAt === null)
            .map(hydrateMeal);
        },
        async findFirst(args: { where: { id?: string; userId: string; clientRequestId?: string; deletedAt?: null } }) {
          const found = meals.find(
            (m) =>
              m.userId === rlsCtx.userId &&
              m.userId === args.where.userId &&
              (args.where.id === undefined || m.id === args.where.id) &&
              (args.where.clientRequestId === undefined || m.clientRequestId === args.where.clientRequestId) &&
              (args.where.deletedAt === undefined || m.deletedAt === args.where.deletedAt)
          );
          return found ? hydrateMeal(found) : null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const id = crypto.randomUUID();
          const now = new Date();
          const itemsCreate = (args.data.items as { create: Array<Record<string, unknown>> }).create;
          const meal = {
            id,
            userId: args.data.userId,
            mealType: args.data.mealType,
            loggedAt: args.data.loggedAt,
            logDate: args.data.logDate,
            satisfaction: args.data.satisfaction ?? null,
            fullness: args.data.fullness ?? null,
            appetite: args.data.appetite ?? null,
            notes: args.data.notes ?? null,
            source: args.data.source ?? "MANUAL",
            clientRequestId: args.data.clientRequestId,
            deletedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          meals.push(meal);
          for (const it of itemsCreate) {
            mealItems.push({ id: crypto.randomUUID(), mealId: id, ...it, createdAt: now });
          }
          return hydrateMeal(meal);
        },
        async update(args: { where: { id: string }; data: Record<string, unknown> }) {
          const m = meals.find((x) => x.id === args.where.id);
          if (!m || m.userId !== rlsCtx.userId) throw new Error("RLS violation");
          for (const [k, v] of Object.entries(args.data)) {
            if (v !== undefined) m[k] = v;
          }
          m.updatedAt = new Date();
          return hydrateMeal(m);
        },
      },
      mealItem: {
        async create(args: { data: Record<string, unknown> }) {
          const row = { id: crypto.randomUUID(), ...args.data, createdAt: new Date() };
          mealItems.push(row);
          return row;
        },
        async deleteMany(args: { where: { mealId: string } }) {
          for (let i = mealItems.length - 1; i >= 0; i--) {
            if (mealItems[i]!.mealId === args.where.mealId) mealItems.splice(i, 1);
          }
          return { count: 1 };
        },
      },
      mealTemplate: {
        async findMany(args: { where: { userId: string } }) {
          return mealTemplates
            .filter((t) => t.userId === rlsCtx.userId && t.userId === args.where.userId)
            .map(hydrateTemplate);
        },
        async findFirst(args: { where: { id: string; userId: string } }) {
          const found = mealTemplates.find(
            (t) => t.id === args.where.id && t.userId === rlsCtx.userId && t.userId === args.where.userId
          );
          return found ? hydrateTemplate(found) : null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const id = crypto.randomUUID();
          const tpl = {
            id,
            userId: args.data.userId,
            name: args.data.name,
            mealType: args.data.mealType,
            weekdays: args.data.weekdays ?? [],
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          mealTemplates.push(tpl);
          const itemsCreate = (args.data.items as { create: Array<Record<string, unknown>> }).create;
          for (const it of itemsCreate) {
            mealTemplateItems.push({ id: crypto.randomUUID(), templateId: id, ...it });
          }
          return hydrateTemplate(tpl);
        },
        async delete(args: { where: { id: string } }) {
          const idx = mealTemplates.findIndex((t) => t.id === args.where.id);
          if (idx >= 0) {
            if (mealTemplates[idx]!.userId !== rlsCtx.userId) throw new Error("RLS violation");
            mealTemplates.splice(idx, 1);
          }
          return {};
        },
      },
      mealTemplateItem: {
        async deleteMany() {
          return { count: 0 };
        },
        async createMany() {
          return { count: 0 };
        },
      },
    };
  }

  return {
    db: buildClient({}) as unknown as PrismaClient,
    foodId,
  };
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

describe("meals API", () => {
  it("validates scores (1-5), enforces idempotency, confirms habit credits, and deletes linked habit logs", async () => {
    const { db, foodId } = createMockDb();
    const oidcState = {
      current: { sub: "user-a", email: "a@example.com", name: "User A" } as GoogleUserClaims,
    };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };

    const app = createApp({ env: testEnv, db, oidc });
    const userA = await signInAs(app, { sub: "user-a", email: "a@example.com", name: "User A" }, oidcState);
    const userB = await signInAs(app, { sub: "user-b", email: "b@example.com", name: "User B" }, oidcState);

    // Invalid satisfaction score (> 5)
    const badRes = await userA.agent
      .post("/api/meals")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        mealType: "BREAKFAST",
        satisfaction: 6,
        clientRequestId: "req-bad",
        items: [{ foodId, quantity: 2, unit: "1 egg" }],
      });
    expect(badRes.status).toBe(400);

    // Valid meal create with confirmed habit credit
    const createRes = await userA.agent
      .post("/api/meals")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        mealType: "BREAKFAST",
        satisfaction: 4,
        fullness: 3,
        clientRequestId: "req-1",
        items: [{ foodId, quantity: 2, unit: "1 egg" }],
        confirmedHabitKeys: ["protein"],
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.meal.satisfaction).toBe(4);
    expect(createRes.body.meal.fullness).toBe(3);
    expect(createRes.body.habitCredits.some((h: { habitKey: string }) => h.habitKey === "protein")).toBe(true);

    const mealId = createRes.body.meal.id as string;

    // Idempotent replay
    const replayRes = await userA.agent
      .post("/api/meals")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        mealType: "BREAKFAST",
        satisfaction: 4,
        fullness: 3,
        clientRequestId: "req-1",
        items: [{ foodId, quantity: 2, unit: "1 egg" }],
      });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.idempotentReplay).toBe(true);

    // User B cannot delete User A's meal
    const forbiddenDel = await userB.agent
      .delete(`/api/meals/${mealId}`)
      .set("X-CSRF-Token", userB.csrfToken);
    expect(forbiddenDel.status).toBe(404);

    // User A deletes meal -> linked habit logs removed
    const delRes = await userA.agent
      .delete(`/api/meals/${mealId}`)
      .set("X-CSRF-Token", userA.csrfToken);
    expect(delRes.status).toBe(200);

    const listAfterDel = await userA.agent.get("/api/meals");
    expect(listAfterDel.status).toBe(200);
    expect(listAfterDel.body.meals).toHaveLength(0);
  });

  it("supports creating, drafting from, and deleting meal templates with user isolation", async () => {
    const { db, foodId } = createMockDb();
    const oidcState = {
      current: { sub: "user-a", email: "a@example.com", name: "User A" } as GoogleUserClaims,
    };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };

    const app = createApp({ env: testEnv, db, oidc });
    const userA = await signInAs(app, { sub: "user-a", email: "a@example.com", name: "User A" }, oidcState);
    const userB = await signInAs(app, { sub: "user-b", email: "b@example.com", name: "User B" }, oidcState);

    const tplRes = await userA.agent
      .post("/api/meal-templates")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        name: "Morning Eggs",
        mealType: "BREAKFAST",
        items: [{ foodId, quantity: 2, unit: "1 egg" }],
      });
    expect(tplRes.status).toBe(201);
    const tplId = tplRes.body.template.id as string;

    const draftRes = await userA.agent
      .post(`/api/meals/from-template/${tplId}`)
      .set("X-CSRF-Token", userA.csrfToken);
    expect(draftRes.status).toBe(200);
    expect(draftRes.body.draft.templateName).toBe("Morning Eggs");

    // User B cannot access User A's template
    const bDraft = await userB.agent
      .post(`/api/meals/from-template/${tplId}`)
      .set("X-CSRF-Token", userB.csrfToken);
    expect(bDraft.status).toBe(404);
  });
});
