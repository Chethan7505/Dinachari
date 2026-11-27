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

interface MockFood {
  id: string;
  ownerUserId: string | null;
  name: string;
  aliases: string[];
  category: string;
  dietType: string;
  basis: "G" | "ML";
  requiresCooking: boolean;
  notes: string | null;
  isActive: boolean;
  servings: Array<{ id: string; label: string; amountInBasis: number; isDefault: boolean }>;
  nutrients: Array<{
    id: string;
    nutrientKey: string;
    amountPer100: number;
    nutrient: { key: string; name: string; unit: string; kind: string };
  }>;
  nutrition: { reference: string; confidence: string; notes: string | null } | null;
}

function createMockDb(): { db: PrismaClient; sharedFoodId: string } {
  const users: Array<Record<string, unknown>> = [];
  const sessions: Array<Record<string, unknown>> = [];
  const sharedFoodId = crypto.randomUUID();
  const foods: MockFood[] = [
    {
      id: sharedFoodId,
      ownerUserId: null,
      name: "Bele Saru (Toor Dal Rasam)",
      aliases: ["bele saru", "rasam"],
      category: "PREPARED_DISH",
      dietType: "VEG",
      basis: "ML",
      requiresCooking: false,
      notes: null,
      isActive: true,
      servings: [{ id: crypto.randomUUID(), label: "1 katori", amountInBasis: 150, isDefault: true }],
      nutrients: [
        {
          id: crypto.randomUUID(),
          nutrientKey: "kcal",
          amountPer100: 38,
          nutrient: { key: "kcal", name: "Energy", unit: "kcal", kind: "MACRO" },
        },
        {
          id: crypto.randomUUID(),
          nutrientKey: "protein",
          amountPer100: 1.8,
          nutrient: { key: "protein", name: "Protein", unit: "g", kind: "MACRO" },
        },
      ],
      nutrition: {
        reference: "INDB (CC BY 4.0)",
        confidence: "ESTIMATED_RECIPE",
        notes: null,
      },
    },
  ];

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
      food: {
        async findMany(args: { where?: { isActive?: boolean; category?: string } }) {
          return foods.filter(
            (f) =>
              (f.ownerUserId === null || f.ownerUserId === rlsCtx.userId) &&
              (args.where?.isActive === undefined || f.isActive === args.where.isActive) &&
              (!args.where?.category || f.category === args.where.category)
          );
        },
        async findFirst(args: { where: { id: string; isActive?: boolean } }) {
          const f = foods.find(
            (x) =>
              x.id === args.where.id &&
              (x.ownerUserId === null || x.ownerUserId === rlsCtx.userId) &&
              (args.where.isActive === undefined || x.isActive === args.where.isActive)
          );
          return f ?? null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.ownerUserId !== rlsCtx.userId) throw new Error("RLS violation");
          const nutCreate = (args.data.nutrients as { create: Array<{ nutrientKey: string; amountPer100: number }> }).create;
          const srvCreate = (args.data.servings as { create: Array<{ label: string; amountInBasis: number; isDefault: boolean }> }).create;
          const nutritionCreate = (args.data.nutrition as { create: { reference: string; confidence: string; notes: string | null } }).create;

          const created: MockFood = {
            id: crypto.randomUUID(),
            ownerUserId: args.data.ownerUserId as string,
            name: args.data.name as string,
            aliases: (args.data.aliases as string[]) ?? [],
            category: args.data.category as string,
            dietType: args.data.dietType as string,
            basis: args.data.basis as "G" | "ML",
            requiresCooking: Boolean(args.data.requiresCooking),
            notes: (args.data.notes as string | null) ?? null,
            isActive: true,
            servings: srvCreate.map((s) => ({ id: crypto.randomUUID(), ...s })),
            nutrients: nutCreate.map((n) => ({
              id: crypto.randomUUID(),
              nutrientKey: n.nutrientKey,
              amountPer100: n.amountPer100,
              nutrient: { key: n.nutrientKey, name: n.nutrientKey, unit: "g", kind: "MACRO" },
            })),
            nutrition: nutritionCreate,
          };
          foods.push(created);
          return created;
        },
        async update(args: { where: { id: string }; data: Record<string, unknown> }) {
          const idx = foods.findIndex((f) => f.id === args.where.id);
          const target = foods[idx]!;
          if (target.ownerUserId !== rlsCtx.userId) throw new Error("RLS violation");
          target.name = (args.data.name as string) ?? target.name;
          return target;
        },
        async delete(args: { where: { id: string } }) {
          const idx = foods.findIndex((f) => f.id === args.where.id);
          if (idx >= 0) {
            if (foods[idx]!.ownerUserId !== rlsCtx.userId) throw new Error("RLS violation");
            foods.splice(idx, 1);
          }
          return {};
        },
      },
    };
  }

  return { db: buildClient({}) as unknown as PrismaClient, sharedFoodId };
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

describe("Foods API", () => {
  const customPayload = {
    name: "Nandini Paneer",
    category: "PROTEIN",
    dietType: "VEG",
    basis: "G",
    nutrients: { kcal: 265, protein: 18 },
    servings: [{ label: "50 g cubes", amountInBasis: 50, isDefault: true }],
  };

  it("searches shared foods by alias, blocks editing shared foods, and isolates custom foods", async () => {
    const { db, sharedFoodId } = createMockDb();
    const oidc = createMockOidc({
      "code-a": { sub: "sub-a", email: "alice@example.com", name: "Alice" },
      "code-b": { sub: "sub-b", email: "bob@example.com", name: "Bob" },
    });
    const app = createApp({ env: testEnv, db, oidc });

    const { agent: alice, csrfToken: aliceCsrf } = await signInAs(app, "code-a");
    const { agent: bob, csrfToken: bobCsrf } = await signInAs(app, "code-b");

    // Search shared food by Kannada alias "bele saru"
    const searchRes = await alice.get("/api/foods?q=bele+saru");
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.foods.length).toBe(1);
    expect(searchRes.body.foods[0].id).toBe(sharedFoodId);
    expect(searchRes.body.foods[0].perDefaultServing.kcal).toBe(57);

    // Nobody can edit or delete a shared food
    const editShared = await alice
      .put(`/api/foods/${sharedFoodId}`)
      .set("X-CSRF-Token", aliceCsrf)
      .send(customPayload);
    expect(editShared.status).toBe(403);
    expect(editShared.body.error.code).toBe("SHARED_FOOD_IMMUTABLE");

    const deleteShared = await alice
      .delete(`/api/foods/${sharedFoodId}`)
      .set("X-CSRF-Token", aliceCsrf);
    expect(deleteShared.status).toBe(403);

    // Alice creates a custom food
    const createRes = await alice
      .post("/api/foods")
      .set("X-CSRF-Token", aliceCsrf)
      .send(customPayload);
    expect(createRes.status).toBe(201);
    const customId = createRes.body.food.id as string;

    // Bob cannot see, edit, or delete Alice's custom food
    const bobGet = await bob.get(`/api/foods/${customId}`);
    expect(bobGet.status).toBe(404);

    const bobEdit = await bob
      .put(`/api/foods/${customId}`)
      .set("X-CSRF-Token", bobCsrf)
      .send({ ...customPayload, name: "Hacked" });
    expect(bobEdit.status).toBe(404);

    const bobDelete = await bob
      .delete(`/api/foods/${customId}`)
      .set("X-CSRF-Token", bobCsrf);
    expect(bobDelete.status).toBe(404);

    // Alice can delete her own custom food
    const aliceDelete = await alice
      .delete(`/api/foods/${customId}`)
      .set("X-CSRF-Token", aliceCsrf);
    expect(aliceDelete.status).toBe(200);
  });
});
