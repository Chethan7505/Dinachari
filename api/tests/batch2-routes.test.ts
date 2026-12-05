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

describe("Batch 2 API routes: Mess Menu, Eat Next, Favorites, PrepType & Recent Meals", () => {
  it("rejects unauthenticated access to all new Batch 2 endpoints", async () => {
    const db = createMockPrismaClient() as unknown as PrismaClient;
    const app = createApp({ env: testEnv, db });

    expect((await request(app).get("/api/mess-menu")).status).toBe(401);
    expect((await request(app).get("/api/eat-next")).status).toBe(401);
    expect((await request(app).get("/api/foods/quick-picks")).status).toBe(401);
    expect((await request(app).get("/api/meals/recent-by-type?mealType=BREAKFAST")).status).toBe(401);
  });

  it("supports food favorites, quick-picks, prepType filters, PG mess menu lifecycle, eat-next, and cross-user isolation", async () => {
    const db = createMockPrismaClient() as unknown as PrismaClient;

    const appA = createApp({
      env: testEnv,
      db,
      oidc: makeOidc({
        sub: "sub-b2-alice",
        email: "alice@example.com",
        name: "Alice",
      }),
    });
    const alice = await signInAndGetCookies(appA);

    // 1. Complete Alice's onboarding (vegetarian PG student)
    const onboardRes = await request(appA)
      .post("/api/onboarding")
      .set("Cookie", alice.cookieHeader)
      .set("X-CSRF-Token", alice.csrf)
      .send({
        displayName: "Alice",
        dateOfBirth: "2002-05-10",
        timezone: "Asia/Kolkata",
        country: "IN",
        sexForEquations: "FEMALE",
        heightCm: 162,
        weightKg: 52,
        activityLevel: "MODERATE",
        goalDirection: "GAIN",
        goals: ["BUILD_MUSCLE", "CONSISTENT_ROUTINE"],
        dietType: "VEGETARIAN",
        allergies: [],
        foodsAvoided: [],
        monthlyFoodBudgetInr: 4500,
        livesInHostelOrPg: true,
        hasFridge: true,
        hasKettleOrCooking: true,
        specialisedNeedsFlag: false,
      });
    expect([200, 201]).toContain(onboardRes.status);

    // 2. Foods: prepType filter + CSRF guard + favorite toggle + quick-picks
    const noCookRes = await request(appA)
      .get("/api/foods?prepType=NO_COOK")
      .set("Cookie", alice.cookieHeader);
    expect(noCookRes.status).toBe(200);
    expect(noCookRes.body.foods.length).toBeGreaterThan(0);
    const targetFoodId = noCookRes.body.foods[0].id as string;

    // Missing CSRF should fail on POST /favorite
    const noCsrfFav = await request(appA)
      .post(`/api/foods/${targetFoodId}/favorite`)
      .set("Cookie", alice.cookieHeader);
    expect(noCsrfFav.status).toBe(403);

    const favOn = await request(appA)
      .post(`/api/foods/${targetFoodId}/favorite`)
      .set("Cookie", alice.cookieHeader)
      .set("X-CSRF-Token", alice.csrf);
    expect([200, 201]).toContain(favOn.status);
    expect(favOn.body.isFavorite).toBe(true);

    const favList = await request(appA)
      .get("/api/foods?favoritesOnly=true")
      .set("Cookie", alice.cookieHeader);
    expect(favList.status).toBe(200);
    expect(favList.body.foods.some((f: { id: string }) => f.id === targetFoodId)).toBe(true);

    const quickPicks = await request(appA)
      .get("/api/foods/quick-picks")
      .set("Cookie", alice.cookieHeader);
    expect(quickPicks.status).toBe(200);
    expect(quickPicks.body.favorites.some((f: { id: string }) => f.id === targetFoodId)).toBe(true);

    // 3. PG Mess Menu: seed starter -> read -> one-tap log
    const seedRes = await request(appA)
      .post("/api/mess-menu/seed-pg-starter")
      .set("Cookie", alice.cookieHeader)
      .set("X-CSRF-Token", alice.csrf);
    expect(seedRes.status).toBe(201);
    expect(seedRes.body.slotCount).toBeGreaterThan(0);

    const menuRes = await request(appA)
      .get("/api/mess-menu")
      .set("Cookie", alice.cookieHeader);
    expect(menuRes.status).toBe(200);
    expect(menuRes.body.menu).not.toBeNull();
    expect(menuRes.body.todaySlots.length).toBeGreaterThan(0);

    const firstSlotId = menuRes.body.todaySlots[0].id as string;
    const firstSlotMealType = menuRes.body.todaySlots[0].mealType as string;

    // 4. Eat-Next returns grounded suggestions including unlogged PG mess slot
    const eatNextRes = await request(appA)
      .get("/api/eat-next")
      .set("Cookie", alice.cookieHeader);
    expect(eatNextRes.status).toBe(200);
    expect(eatNextRes.body.suggestions.length).toBeGreaterThan(0);
    expect(eatNextRes.body.budgetRemainingInr).toBe(4500);

    // 5. One-tap "I ate this" logs the mess slot as a meal
    const logSlotRes = await request(appA)
      .post(`/api/mess-menu/slots/${firstSlotId}/log`)
      .set("Cookie", alice.cookieHeader)
      .set("X-CSRF-Token", alice.csrf)
      .send({ clientRequestId: "mess-log-test-1" });
    expect(logSlotRes.status).toBe(201);

    // Idempotent replay returns 200
    const replayRes = await request(appA)
      .post(`/api/mess-menu/slots/${firstSlotId}/log`)
      .set("Cookie", alice.cookieHeader)
      .set("X-CSRF-Token", alice.csrf)
      .send({ clientRequestId: "mess-log-test-1" });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.idempotentReplay).toBe(true);

    // 6. Recent meals by type returns the logged meal
    const recentRes = await request(appA)
      .get(`/api/meals/recent-by-type?mealType=${encodeURIComponent(firstSlotMealType)}`)
      .set("Cookie", alice.cookieHeader);
    expect(recentRes.status).toBe(200);
    expect(recentRes.body.meals.length).toBe(1);

    // 7. Cross-user authorization check: Bob cannot log or delete Alice's mess slot
    const appB = createApp({
      env: testEnv,
      db,
      oidc: makeOidc({
        sub: "sub-b2-bob",
        email: "bob@example.com",
        name: "Bob",
      }),
    });
    const bob = await signInAndGetCookies(appB);

    const bobDeleteAliceSlot = await request(appB)
      .delete(`/api/mess-menu/slots/${firstSlotId}`)
      .set("Cookie", bob.cookieHeader)
      .set("X-CSRF-Token", bob.csrf);
    expect(bobDeleteAliceSlot.status).toBe(404);

    const bobLogAliceSlot = await request(appB)
      .post(`/api/mess-menu/slots/${firstSlotId}/log`)
      .set("Cookie", bob.cookieHeader)
      .set("X-CSRF-Token", bob.csrf)
      .send({});
    expect(bobLogAliceSlot.status).toBe(404);

    const bobMenu = await request(appB)
      .get("/api/mess-menu")
      .set("Cookie", bob.cookieHeader);
    expect(bobMenu.status).toBe(200);
    expect(bobMenu.body.menu).toBeNull();
  });
});
