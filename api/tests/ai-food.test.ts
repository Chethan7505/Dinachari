import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import type { AppEnv } from "../src/env.js";
import { createGroqFoodProvider } from "../src/lib/ai/groqProvider.js";
import type { AiFoodProvider } from "../src/lib/ai/types.js";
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
  AI_DAILY_USER_LIMIT: 2,
};

function createMockDb(): PrismaClient & { getMealsCount: () => number } {
  const users: Array<Record<string, unknown>> = [];
  const sessions: Array<Record<string, unknown>> = [];
  const foods: Array<Record<string, unknown>> = [
    {
      id: "11111111-1111-4111-8111-111111111111",
      ownerUserId: null,
      name: "Idli",
      aliases: ["idlis"],
      basis: "PER_100G",
      isActive: true,
      servings: [{ id: "s1", label: "1 piece (40 g)", amountInBasis: 40, isDefault: true }],
    },
    {
      id: "22222222-2222-4222-8222-222222222222",
      ownerUserId: "user-b-only",
      name: "Secret User B Shake",
      aliases: ["secret shake"],
      basis: "PER_100ML",
      isActive: true,
      servings: [{ id: "s2", label: "1 glass (250 ml)", amountInBasis: 250, isDefault: true }],
    },
  ];
  const aiUsageLogs: Array<Record<string, unknown>> = [];
  const meals: Array<Record<string, unknown>> = [];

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
      food: {
        async findMany(args: { where: { OR?: Array<{ ownerUserId: string | null }> } }) {
          const allowedOwners = new Set(
            (args.where.OR ?? []).map((o) => o.ownerUserId)
          );
          return foods.filter(
            (f) => allowedOwners.has(f.ownerUserId as string | null) && (f.ownerUserId === null || f.ownerUserId === rlsCtx.userId)
          );
        },
      },
      aiUsageLog: {
        async count(args: { where: { userId: string; logDate: Date; status: string } }) {
          const iso = args.where.logDate.toISOString().slice(0, 10);
          return aiUsageLogs.filter(
            (l) =>
              l.userId === args.where.userId &&
              l.userId === rlsCtx.userId &&
              (l.logDate as Date).toISOString().slice(0, 10) === iso &&
              l.status === args.where.status
          ).length;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), createdAt: new Date(), ...args.data };
          aiUsageLogs.push(row);
          return row;
        },
      },
      getMealsCount: () => meals.length,
    };
  }

  return buildClient({}) as unknown as PrismaClient & { getMealsCount: () => number };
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

describe("AI Food Assistant API routes", () => {
  it("estimates text & photo without creating Meal rows, enforces daily cap, and isolates users", async () => {
    const db = createMockDb();
    const oidcState = { current: { sub: "a1", email: "a1@example.com", name: "A1" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };

    const mockProvider: AiFoodProvider = {
      providerName: "groq",
      isConfigured: () => true,
      getTextModel: () => "mock-text",
      getVisionModel: () => "mock-vision",
      listAvailableModels: async () => ["mock-text", "mock-vision"],
      resolveActiveModels: async () => ({
        textModel: "mock-text",
        visionModel: "mock-vision",
      }),
      async analyzeFoodText() {
        return {
          provider: "groq",
          model: "mock-text",
          items: [
            { name: "Idli", quantity: 3, unit: "piece", confidence: "HIGH" },
            { name: "Secret User B Shake", quantity: 1, unit: "glass", confidence: "MEDIUM" },
          ],
          rawNotes: "Estimated",
        };
      },
      async analyzeFoodPhoto() {
        return {
          provider: "groq",
          model: "mock-vision",
          items: [{ name: "Idli", quantity: 2, unit: "piece", confidence: "HIGH" }],
        };
      },
    };

    const app = createApp({ env: testEnv, db, oidc, aiProvider: mockProvider });
    const userA = await signInAs(app, { sub: "a1", email: "a1@example.com", name: "A1" }, oidcState);
    const userB = await signInAs(app, { sub: "b1", email: "b1@example.com", name: "B1" }, oidcState);

    const statusA = await userA.agent.get("/api/ai/status");
    expect(statusA.status).toBe(200);
    expect(statusA.body).toEqual({
      configured: true,
      dailyLimit: 2,
      usedToday: 0,
      remainingToday: 2,
      activeTextModel: "mock-text",
      activeVisionModel: "mock-vision",
    });

    // 1st estimate (text) -> matches Idli, does NOT match User B's custom food
    const textRes = await userA.agent
      .post("/api/ai/estimate-text")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ text: "3 idlis and secret shake" });
    expect(textRes.status).toBe(200);
    expect(textRes.body.isEstimate).toBe(true);
    expect(textRes.body.items[0].matchStatus).toBe("MATCHED");
    expect(textRes.body.items[0].matchedFoodId).toBe("11111111-1111-4111-8111-111111111111");
    expect(textRes.body.items[1].matchStatus).toBe("UNMATCHED");
    expect(db.getMealsCount()).toBe(0);

    // 2nd estimate (photo) -> hits remainingToday = 0
    const photoRes = await userA.agent
      .post("/api/ai/estimate-photo")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        imageBase64: "a".repeat(64),
        mimeType: "image/jpeg",
      });
    expect(photoRes.status).toBe(200);
    expect(photoRes.body.quota.remaining).toBe(0);
    expect(db.getMealsCount()).toBe(0);

    // 3rd estimate for User A -> 429 daily limit
    const cappedRes = await userA.agent
      .post("/api/ai/estimate-text")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ text: "1 idli" });
    expect(cappedRes.status).toBe(429);

    // User B still has full quota
    const statusB = await userB.agent.get("/api/ai/status");
    expect(statusB.body.remainingToday).toBe(2);
  });

  it("returns clean 503 fallback when GROQ_API_KEY is unset", async () => {
    const db = createMockDb();
    const oidcState = { current: { sub: "a2", email: "a2@example.com", name: "A2" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };
    const app = createApp({ env: testEnv, db, oidc }); // default GroqFoodProvider with no GROQ_API_KEY
    const user = await signInAs(app, { sub: "a2", email: "a2@example.com", name: "A2" }, oidcState);

    const status = await user.agent.get("/api/ai/status");
    expect(status.status).toBe(200);
    expect(status.body.configured).toBe(false);

    const res = await user.agent
      .post("/api/ai/estimate-text")
      .set("X-CSRF-Token", user.csrfToken)
      .send({ text: "2 eggs" });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("AI_NOT_CONFIGURED");
  });

  it("recovers from 404 model_not_found via live /models discovery and formats vision payloads without response_format", async () => {
    const fetchCalls: Array<{ url: string; body?: Record<string, unknown> }> = [];
    const originalFetch = globalThis.fetch;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const parsedBody = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
      fetchCalls.push({ url, body: parsedBody });

      if (url.endsWith("/models")) {
        return new Response(
          JSON.stringify({
            data: [
              { id: "whisper-large-v3" },
              { id: "llama-3.3-70b-versatile" },
              { id: "meta-llama/llama-4-scout-17b-16e-instruct" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (parsedBody?.model === "stale-deprecated-model") {
        return new Response(
          JSON.stringify({ error: { code: "model_not_found", type: "invalid_request_error" } }),
          { status: 404, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  items: [{ name: "Idli", quantity: 2, unit: "piece", confidence: "HIGH" }],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    try {
      const provider = createGroqFoodProvider({
        ...testEnv,
        GROQ_API_KEY: "gsk_test_key",
        GROQ_TEXT_MODEL: "stale-deprecated-model",
        GROQ_VISION_MODEL: "stale-deprecated-model",
      });

      const textRes = await provider.analyzeFoodText({ text: "2 idlis" });
      expect(textRes.model).toBe("llama-3.3-70b-versatile");
      expect(textRes.items[0]?.name).toBe("Idli");

      const photoRes = await provider.analyzeFoodPhoto({
        imageBase64: "AAAA",
        mimeType: "image/jpeg",
      });
      expect(photoRes.model).toBe("meta-llama/llama-4-scout-17b-16e-instruct");

      // Vision call must NOT send response_format and must send data URL image_url
      const visionCall = fetchCalls.find(
        (c) => c.body?.model === "meta-llama/llama-4-scout-17b-16e-instruct"
      );
      expect(visionCall?.body?.["response_format"]).toBeUndefined();
      const userMsg = (visionCall?.body?.["messages"] as Array<{ content: unknown }>)[1];
      expect(JSON.stringify(userMsg?.content)).toContain("data:image/jpeg;base64,AAAA");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
