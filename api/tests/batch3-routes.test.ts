import type { PrismaClient } from "@prisma/client";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { AppEnv } from "../src/env.js";
import { createMockPrismaClient } from "../src/lib/mockPrisma.js";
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

function makeOidc(claims: GoogleUserClaims): OidcProvider {
  return {
    buildAuthUrl({ state }) {
      return `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`;
    },
    async exchangeCodeAndVerifyIdToken() {
      return claims;
    },
  };
}

async function signInAndGetCookies(
  app: ReturnType<typeof createApp>
): Promise<{ cookieHeader: string; csrf: string }> {
  const start = await request(app).get("/api/auth/google");
  const location = start.headers.location as string;
  const state = new URL(location).searchParams.get("state")!;
  const startCookies = (start.headers["set-cookie"] as unknown as string[]) ?? [];

  const cb = await request(app)
    .get(`/api/auth/google/callback?code=ok&state=${encodeURIComponent(state)}`)
    .set("Cookie", startCookies);

  expect(cb.status).toBe(302);
  const authCookies = (cb.headers["set-cookie"] as unknown as string[]) ?? [];
  const cookieHeader = authCookies.map((c) => c.split(";")[0]).join("; ");
  const csrfCookie = authCookies
    .map((c) => c.split(";")[0] ?? "")
    .find((c) => c.startsWith("dinachari_csrf="));
  const csrf = csrfCookie ? decodeURIComponent(csrfCookie.split("=")[1] ?? "") : "";
  return { cookieHeader, csrf };
}

describe("Batch 3 & Live Watch Auto-Sync API routes", () => {
  it("supports live wearable sync tokens, Bearer auth ingestion, deduplication, revocation, and cross-user isolation", async () => {
    const db = createMockPrismaClient() as unknown as PrismaClient;

    const appA = createApp({
      env: testEnv,
      db,
      oidc: makeOidc({
        sub: "sub-b3-alice",
        email: "alice3@example.com",
        name: "Alice",
      }),
    });
    const alice = await signInAndGetCookies(appA);

    // Reject missing Bearer token on live-sync
    expect((await request(appA).post("/api/wearables/live-sync").send({})).status).toBe(401);

    // Create personal sync token (requires CSRF)
    const noCsrf = await request(appA)
      .post("/api/wearables/sync-tokens")
      .set("Cookie", alice.cookieHeader)
      .send({ label: "Noise Watch" });
    expect(noCsrf.status).toBe(403);

    const tokenRes = await request(appA)
      .post("/api/wearables/sync-tokens")
      .set("Cookie", alice.cookieHeader)
      .set("X-CSRF-Token", alice.csrf)
      .send({
        label: "Realme + NoiseFit",
        provider: "HEALTH_CONNECT",
        deviceName: "Noise ColorFit",
      });
    expect(tokenRes.status).toBe(201);
    const rawToken = tokenRes.body.rawToken as string;
    const tokenId = tokenRes.body.token.id as string;
    expect(rawToken.startsWith("dnc_live_")).toBe(true);
    expect(tokenRes.body.token.tokenHash).toBeUndefined();

    // Push live watch summary with Bearer token (no cookie/CSRF required)
    const today = new Date().toISOString().slice(0, 10);
    const livePayload = {
      activitySummaries: [
        {
          date: today,
          steps: 8120,
          distanceMeters: 5700,
          restingHeartRateBpm: 63,
          spo2Pct: 98,
          externalId: `hc-live-${today}`,
        },
      ],
    };

    const sync1 = await request(appA)
      .post("/api/wearables/live-sync")
      .set("Authorization", `Bearer ${rawToken}`)
      .send(livePayload);
    expect(sync1.status).toBe(201);
    expect(sync1.body.counts.toCreate).toBe(1);

    // Replay same payload -> deduplicated cleanly
    const sync2 = await request(appA)
      .post("/api/wearables/live-sync")
      .set("Authorization", `Bearer ${rawToken}`)
      .send(livePayload);
    expect(sync2.status).toBe(201);
    expect(sync2.body.counts.toCreate).toBe(0);
    expect(sync2.body.counts.duplicates).toBe(1);

    // Verify activity appears in Alice's Activity feed
    const actRes = await request(appA)
      .get("/api/activity")
      .set("Cookie", alice.cookieHeader);
    expect(actRes.status).toBe(200);
    expect(actRes.body.entries.length).toBe(1);
    expect(actRes.body.entries[0].steps).toBe(8120);

    // Cross-user isolation: Bob cannot revoke Alice's sync token
    const appB = createApp({
      env: testEnv,
      db,
      oidc: makeOidc({
        sub: "sub-b3-bob",
        email: "bob3@example.com",
        name: "Bob",
      }),
    });
    const bob = await signInAndGetCookies(appB);
    const bobRevoke = await request(appB)
      .delete(`/api/wearables/sync-tokens/${tokenId}`)
      .set("Cookie", bob.cookieHeader)
      .set("X-CSRF-Token", bob.csrf);
    expect(bobRevoke.status).toBe(404);

    // Alice revokes token -> subsequent live-sync fails with 401
    const revokeRes = await request(appA)
      .delete(`/api/wearables/sync-tokens/${tokenId}`)
      .set("Cookie", alice.cookieHeader)
      .set("X-CSRF-Token", alice.csrf);
    expect(revokeRes.status).toBe(200);

    const syncAfterRevoke = await request(appA)
      .post("/api/wearables/live-sync")
      .set("Authorization", `Bearer ${rawToken}`)
      .send(livePayload);
    expect(syncAfterRevoke.status).toBe(401);
  });

  it("supports barcode lookup, PG-room recipes, auto-grocery planner, and value insights", async () => {
    const db = createMockPrismaClient() as unknown as PrismaClient;

    const mockFetch = (async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("8901491101837")) {
        return new Response(
          JSON.stringify({
            status: 1,
            product: {
              product_name: "High Protein Oats",
              brands: "Quaker",
              serving_size: "40 g",
              categories_tags: ["en:oats"],
              nutriments: {
                "energy-kcal_100g": 389,
                proteins_100g: 14,
                carbohydrates_100g: 66,
                fat_100g: 7,
                fiber_100g: 10,
              },
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ status: 0 }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const app = createApp({
      env: testEnv,
      db,
      fetchImpl: mockFetch,
      oidc: makeOidc({
        sub: "sub-b3-priya",
        email: "priya@example.com",
        name: "Priya",
      }),
    });
    const priya = await signInAndGetCookies(app);

    // 1. Barcode validation & lookup
    const badBarcode = await request(app)
      .get("/api/foods/barcode/not-a-barcode")
      .set("Cookie", priya.cookieHeader);
    expect(badBarcode.status).toBe(400);

    const goodBarcode = await request(app)
      .get("/api/foods/barcode/8901491101837")
      .set("Cookie", priya.cookieHeader);
    expect(goodBarcode.status).toBe(200);
    expect(goodBarcode.body.product.name).toBe("Quaker High Protein Oats");
    expect(goodBarcode.body.product.attribution).toContain("ODbL");

    const missingBarcode = await request(app)
      .get("/api/foods/barcode/0000000000000")
      .set("Cookie", priya.cookieHeader);
    expect(missingBarcode.status).toBe(404);

    // 2. Build a PG-room kettle recipe using seeded foods
    const foodsRes = await request(app)
      .get("/api/foods?limit=5")
      .set("Cookie", priya.cookieHeader);
    expect(foodsRes.status).toBe(200);
    const f1 = foodsRes.body.foods[0];
    const f2 = foodsRes.body.foods[1];

    const createRecipeRes = await request(app)
      .post("/api/recipes")
      .set("Cookie", priya.cookieHeader)
      .set("X-CSRF-Token", priya.csrf)
      .send({
        name: "Kettle Hostel Bowl",
        prepType: "KETTLE",
        servingsCount: 1,
        servingLabel: "1 bowl",
        ingredients: [
          { foodId: f1.id, quantity: 1, unitLabel: f1.defaultServing?.label ?? "100 g" },
          { foodId: f2.id, quantity: 1, unitLabel: f2.defaultServing?.label ?? "100 g" },
        ],
      });
    expect(createRecipeRes.status).toBe(201);
    expect(createRecipeRes.body.recipe.linkedFoodId).toBeTruthy();

    // 3. Auto-grocery planner adds missing recipe ingredients
    const planRes = await request(app)
      .post("/api/grocery-list/generate-from-plan")
      .set("Cookie", priya.cookieHeader)
      .set("X-CSRF-Token", priya.csrf);
    expect(planRes.status).toBe(201);
    expect(planRes.body.addedCount).toBeGreaterThanOrEqual(2);

    // Running it again immediately does not duplicate pending items
    const planRes2 = await request(app)
      .post("/api/grocery-list/generate-from-plan")
      .set("Cookie", priya.cookieHeader)
      .set("X-CSRF-Token", priya.csrf);
    expect(planRes2.status).toBe(201);
    expect(planRes2.body.addedCount).toBe(0);

    // 4. Mark first grocery item purchased with INR cost -> verify value insights
    const grocList = await request(app)
      .get("/api/grocery-list")
      .set("Cookie", priya.cookieHeader);
    const firstGroc = grocList.body.items[0];
    const purchaseRes = await request(app)
      .post(`/api/grocery-list/${firstGroc.id}/purchase`)
      .set("Cookie", priya.cookieHeader)
      .set("X-CSRF-Token", priya.csrf)
      .send({
        actualQuantity: 500,
        amountInr: 120,
        expenseCategory: "GROCERIES",
        clientRequestId: "pur-b3-1",
      });
    expect(purchaseRes.status).toBe(200);

    const insightsRes = await request(app)
      .get("/api/inventory/value-insights")
      .set("Cookie", priya.cookieHeader);
    expect(insightsRes.status).toBe(200);
    expect(insightsRes.body.priceHistory.length).toBeGreaterThan(0);
  });
});
