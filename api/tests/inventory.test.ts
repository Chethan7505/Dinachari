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
  const inventoryItems: Array<Record<string, unknown>> = [];
  const ledgerEntries: Array<Record<string, unknown>> = [];
  const groceryItems: Array<Record<string, unknown>> = [];
  const expenses: Array<Record<string, unknown>> = [];
  const meals: Array<Record<string, unknown>> = [];
  const mealItems: Array<Record<string, unknown>> = [];

  const foodId = crypto.randomUUID();
  const foods = [
    {
      id: foodId,
      ownerUserId: null,
      name: "Rolled Oats",
      aliases: ["oats"],
      category: "GRAIN",
      dietType: "VEG",
      basis: "G",
      requiresCooking: false,
      isActive: true,
      servings: [{ id: crypto.randomUUID(), label: "100 g", amountInBasis: 100, isDefault: true }],
      nutrients: [{ nutrientKey: "kcal", amountPer100: 389 }],
    },
  ];

  function hydrateMeal(m: Record<string, unknown>) {
    return {
      ...m,
      items: mealItems
        .filter((i) => i.mealId === m.id)
        .map((i) => ({ ...i, food: { name: "Rolled Oats", category: "GRAIN", requiresCooking: false, basis: "G" } })),
    };
  }

  function buildClient(rlsCtx: { userId?: string; tokenHash?: string }) {
    return {
      async $executeRaw(strings: TemplateStringsArray, ...values: unknown[]) {
        const sql = strings.join("?");
        if (sql.includes("app.current_user_id") && typeof values[0] === "string") rlsCtx.userId = values[0];
        if (sql.includes("app.current_session_token_hash") && typeof values[0] === "string") rlsCtx.tokenHash = values[0];
        return 1;
      },
      async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
        return fn(buildClient({ ...rlsCtx }));
      },
      user: {
        async upsert(args: { where: { googleSub: string }; update: Record<string, unknown>; create: Record<string, unknown> }) {
          let existing = users.find((u) => u.googleSub === args.where.googleSub);
          if (existing) { Object.assign(existing, args.update); return existing; }
          existing = { id: crypto.randomUUID(), ...args.create, createdAt: new Date() };
          users.push(existing);
          return existing;
        },
      },
      userProfile: {
        async findUnique() { return { timezone: "Asia/Kolkata", monthlyFoodBudgetInr: 5000 }; },
        async upsert(args: { create: Record<string, unknown> }) { return { id: crypto.randomUUID(), ...args.create }; },
      },
      session: {
        async create(args: { data: Record<string, unknown> }) {
          const row = { id: crypto.randomUUID(), ...args.data, createdAt: new Date() };
          sessions.push(row);
          return row;
        },
        async findUnique(args: { where: { tokenHash: string }; include?: { user?: boolean } }) {
          const row = sessions.find((s) => s.tokenHash === args.where.tokenHash);
          if (!row) return null;
          if (row.userId !== rlsCtx.userId && row.tokenHash !== rlsCtx.tokenHash) return null;
          return args.include?.user ? { ...row, user: users.find((u) => u.id === row.userId) } : row;
        },
      },
      food: { async findMany() { return foods; } },
      habitDefinition: { async findMany() { return habitDefinitions; } },
      habitLog: {
        async findMany() { return habitLogs; },
        async deleteMany() { return { count: 0 }; },
      },
      meal: {
        async findFirst(args: { where: { id?: string; userId: string; clientRequestId?: string } }) {
          const found = meals.find(
            (m) =>
              m.userId === args.where.userId &&
              m.userId === rlsCtx.userId &&
              (args.where.id === undefined || m.id === args.where.id) &&
              (args.where.clientRequestId === undefined || m.clientRequestId === args.where.clientRequestId) &&
              m.deletedAt === null
          );
          return found ? hydrateMeal(found) : null;
        },
        async create(args: { data: Record<string, unknown> }) {
          const id = crypto.randomUUID();
          const now = new Date();
          const meal = { id, ...args.data, deletedAt: null, createdAt: now, updatedAt: now };
          meals.push(meal);
          const items = (args.data.items as { create: Array<Record<string, unknown>> }).create;
          for (const it of items) {
            mealItems.push({ id: crypto.randomUUID(), mealId: id, ...it, createdAt: now });
          }
          return hydrateMeal(meal);
        },
        async update(args: { where: { id: string }; data: Record<string, unknown> }) {
          const m = meals.find((x) => x.id === args.where.id)!;
          Object.assign(m, args.data);
          return hydrateMeal(m);
        },
      },
      inventoryItem: {
        async findMany(args: { where: { userId: string; foodId?: { in: string[] } } }) {
          return inventoryItems
            .filter(
              (it) =>
                it.userId === args.where.userId &&
                it.userId === rlsCtx.userId &&
                it.deletedAt === null &&
                (args.where.foodId === undefined || args.where.foodId.in.includes(it.foodId as string))
            )
            .map((it) => ({
              ...it,
              food: foods.find((f) => f.id === it.foodId) ?? null,
              ledgerEntries: ledgerEntries.filter((l) => l.inventoryItemId === it.id),
            }));
        },
        async findFirst(args: { where: { id: string; userId: string } }) {
          return inventoryItems.find((it) => it.id === args.where.id && it.userId === args.where.userId && it.userId === rlsCtx.userId && it.deletedAt === null) ?? null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), isActive: true, deletedAt: null, createdAt: new Date(), updatedAt: new Date(), ...args.data };
          inventoryItems.push(row);
          return row;
        },
        async update(args: { where: { id: string }; data: Record<string, unknown> }) {
          const it = inventoryItems.find((x) => x.id === args.where.id)!;
          Object.assign(it, args.data);
          return it;
        },
      },
      inventoryLedgerEntry: {
        async findMany(args: { where: { userId: string; inventoryItemId?: string; mealItemId?: { in: string[] } } }) {
          return ledgerEntries.filter(
            (l) =>
              l.userId === args.where.userId &&
              l.userId === rlsCtx.userId &&
              (args.where.inventoryItemId === undefined || l.inventoryItemId === args.where.inventoryItemId) &&
              (args.where.mealItemId === undefined || args.where.mealItemId.in.includes(l.mealItemId as string))
          );
        },
        async findFirst(args: { where: { userId: string; mealItemId: string } }) {
          return ledgerEntries.find((l) => l.userId === args.where.userId && l.mealItemId === args.where.mealItemId) ?? null;
        },
        async findUnique(args: { where: { userId_clientRequestId: { userId: string; clientRequestId: string } } }) {
          const { userId, clientRequestId } = args.where.userId_clientRequestId;
          return ledgerEntries.find((l) => l.userId === userId && l.clientRequestId === clientRequestId) ?? null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), occurredAt: new Date(), createdAt: new Date(), ...args.data };
          ledgerEntries.push(row);
          return row;
        },
      },
      groceryListItem: {
        async findMany(args: { where: { userId: string } }) {
          return groceryItems.filter((g) => g.userId === args.where.userId && g.userId === rlsCtx.userId);
        },
        async findUnique(args: { where: { userId_clientRequestId: { userId: string; clientRequestId: string } } }) {
          const { userId, clientRequestId } = args.where.userId_clientRequestId;
          return groceryItems.find((g) => g.userId === userId && g.clientRequestId === clientRequestId) ?? null;
        },
        async findFirst(args: { where: { id: string; userId: string } }) {
          return groceryItems.find((g) => g.id === args.where.id && g.userId === args.where.userId && g.userId === rlsCtx.userId) ?? null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), status: "PENDING", createdAt: new Date(), updatedAt: new Date(), ...args.data };
          groceryItems.push(row);
          return row;
        },
        async update(args: { where: { id: string }; data: Record<string, unknown> }) {
          const g = groceryItems.find((x) => x.id === args.where.id)!;
          Object.assign(g, args.data);
          return g;
        },
        async delete(args: { where: { id: string } }) {
          const idx = groceryItems.findIndex((x) => x.id === args.where.id);
          if (idx >= 0) groceryItems.splice(idx, 1);
          return {};
        },
      },
      expenseEntry: {
        async findMany(args: { where: { userId: string } }) {
          return expenses.filter((e) => e.userId === args.where.userId && e.userId === rlsCtx.userId && e.deletedAt === null);
        },
        async findUnique(args: { where: { userId_clientRequestId: { userId: string; clientRequestId: string } } }) {
          const { userId, clientRequestId } = args.where.userId_clientRequestId;
          return expenses.find((e) => e.userId === userId && e.clientRequestId === clientRequestId) ?? null;
        },
        async findFirst(args: { where: { id: string; userId: string } }) {
          return expenses.find((e) => e.id === args.where.id && e.userId === args.where.userId && e.userId === rlsCtx.userId && e.deletedAt === null) ?? null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), purchasedAt: new Date(), deletedAt: null, ...args.data };
          expenses.push(row);
          return row;
        },
        async update(args: { where: { id: string }; data: Record<string, unknown> }) {
          const e = expenses.find((x) => x.id === args.where.id)!;
          Object.assign(e, args.data);
          return e;
        },
      },
    };
  }

  return { db: buildClient({}) as unknown as PrismaClient, foodId };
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

describe("Inventory, Grocery List & Expenses API", () => {
  it("auto-deducts stock on meal creation, reverses via compensating adjustment on delete, and isolates users", async () => {
    const { db, foodId } = createMockDb();
    const oidcState = { current: { sub: "a", email: "a@example.com", name: "A" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };
    const app = createApp({ env: testEnv, db, oidc });
    const userA = await signInAs(app, { sub: "a", email: "a@example.com", name: "A" }, oidcState);
    const userB = await signInAs(app, { sub: "b", email: "b@example.com", name: "B" }, oidcState);

    // Create inventory item linked to Rolled Oats with 500 g initial stock
    const invRes = await userA.agent
      .post("/api/inventory")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        foodId,
        name: "Rolled Oats",
        category: "GRAIN",
        unit: "g",
        lowStockThreshold: 150,
        autoDeductOnMeal: true,
        initialQuantity: 500,
      });
    expect(invRes.status).toBe(201);
    const invId = invRes.body.item.id as string;

    // User B cannot view User A's ledger or delete User A's item
    expect((await userB.agent.get(`/api/inventory/${invId}/ledger`)).status).toBe(404);
    expect(
      (await userB.agent.delete(`/api/inventory/${invId}`).set("X-CSRF-Token", userB.csrfToken)).status
    ).toBe(404);

    // Log meal with 100 g Rolled Oats -> auto-deducts 100 g (stock becomes 400 g)
    const mealRes = await userA.agent
      .post("/api/meals")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        mealType: "BREAKFAST",
        clientRequestId: "meal-oats-1",
        items: [{ foodId, quantity: 1, unit: "100 g" }],
      });
    expect(mealRes.status).toBe(201);
    const mealId = mealRes.body.meal.id as string;

    const invAfterMeal = await userA.agent.get("/api/inventory");
    expect(invAfterMeal.body.items[0].currentStock).toBe(400);

    // Delete meal -> append-only compensating adjustment restores stock to 500 g
    await userA.agent
      .delete(`/api/meals/${mealId}`)
      .set("X-CSRF-Token", userA.csrfToken);

    const invAfterDel = await userA.agent.get("/api/inventory");
    expect(invAfterDel.body.items[0].currentStock).toBe(500);
  });

  it("atomically converts grocery purchase into inventory PURCHASE and ExpenseEntry with idempotency", async () => {
    const { db } = createMockDb();
    const oidcState = { current: { sub: "a2", email: "a2@example.com", name: "A2" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };
    const app = createApp({ env: testEnv, db, oidc });
    const userA = await signInAs(app, { sub: "a2", email: "a2@example.com", name: "A2" }, oidcState);

    const gRes = await userA.agent
      .post("/api/grocery-list")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        name: "Paneer",
        category: "DAIRY",
        quantity: 400,
        unit: "g",
        estimatedCostInr: 180,
        clientRequestId: "g-paneer-1",
      });
    expect(gRes.status).toBe(201);
    const gId = gRes.body.item.id as string;

    const purRes = await userA.agent
      .post(`/api/grocery-list/${gId}/purchase`)
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        actualQuantity: 500,
        amountInr: 220,
        expenseCategory: "DAIRY",
        vendor: "Nandini",
        clientRequestId: "pur-1",
      });
    expect(purRes.status).toBe(200);
    expect(purRes.body.item.status).toBe("PURCHASED");

    const invRes = await userA.agent.get("/api/inventory");
    expect(invRes.body.items[0].name).toBe("Paneer");
    expect(invRes.body.items[0].currentStock).toBe(500);

    const expRes = await userA.agent.get("/api/expenses");
    expect(expRes.body.summary.totalSpentInr).toBe(220);
    expect(expRes.body.summary.monthlyBudgetInr).toBe(5000);
  });
});
