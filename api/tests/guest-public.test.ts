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

describe("Guest public endpoints & guided workout plan routes", () => {
  it("serves public target estimator, public food library, and public guided workout preview without auth", async () => {
    const db = createMockPrismaClient() as unknown as PrismaClient;
    const app = createApp({
      env: testEnv,
      db,
      oidc: makeOidc({ sub: "sub-1", email: "user1@example.com", name: "User One" }),
    });

    // 1. Public target estimator (stateless)
    const est = await request(app)
      .post("/api/public/estimate-targets")
      .set("Origin", testEnv.APP_URL)
      .send({
        dateOfBirth: "2001-06-15",
        sexForEquations: "MALE",
        heightCm: 175,
        weightKg: 70,
        activityLevel: "VERY",
        goalDirection: "GAIN",
        goals: ["BUILD_MUSCLE"],
        dietType: "VEGETARIAN",
        specialisedNeedsFlag: false,
      });
    expect(est.status).toBe(200);
    const proteinTarget = (
      est.body.startingTargets.targets as Array<{ key: string; value: number }>
    ).find((t) => t.key === "PROTEIN_G");
    expect(proteinTarget?.value).toBe(112);

    // 2. Public food library
    const foods = await request(app).get("/api/foods/public?limit=10");
    expect(foods.status).toBe(200);
    expect(Array.isArray(foods.body.items)).toBe(true);

    // 3. Public guided workout catalog
    const catalog = await request(app).get("/api/public/workouts/guided-catalog");
    expect(catalog.status).toBe(200);
    expect(catalog.body.exercises.length).toBeGreaterThanOrEqual(25);
    expect(catalog.body.routines.length).toBeGreaterThanOrEqual(8);

    // 4. Public personalized plan preview
    const preview = await request(app)
      .post("/api/public/workouts/preview-plan")
      .set("Origin", testEnv.APP_URL)
      .send({
        equipmentAccess: "HOME_NO_EQUIPMENT",
        goalFocus: "BALANCED",
        daysPerWeek: 4,
        preferredMinutes: 25,
        experienceLevel: "BEGINNER",
      });
    expect(preview.status).toBe(200);
    expect(preview.body.plan.days).toHaveLength(7);

    // 5. Private endpoints remain strictly protected (401)
    const privPlan = await request(app).get("/api/workouts/plan");
    expect(privPlan.status).toBe(401);
  });

  it("allows authenticated users to generate, customize, persist, and auto-log a guided workout", async () => {
    const db = createMockPrismaClient() as unknown as PrismaClient;
    const app = createApp({
      env: testEnv,
      db,
      oidc: makeOidc({ sub: "sub-2", email: "user2@example.com", name: "User Two" }),
    });
    const { cookieHeader, csrf } = await signInAndGetCookies(app);

    // Generate plan
    const gen = await request(app)
      .post("/api/workouts/plan/generate")
      .set("Cookie", cookieHeader)
      .set("Origin", testEnv.APP_URL)
      .set("X-CSRF-Token", csrf)
      .send({
        equipmentAccess: "HOME_DUMBBELLS",
        goalFocus: "STRENGTH_MUSCLE",
        daysPerWeek: 4,
        preferredMinutes: 30,
        experienceLevel: "INTERMEDIATE",
      });
    expect(gen.status).toBe(201);
    expect(gen.body.plan.days).toHaveLength(7);

    // Saved plan must NOT pollute regular workout-templates list
    const tpls = await request(app)
      .get("/api/workout-templates")
      .set("Cookie", cookieHeader);
    expect(tpls.status).toBe(200);
    expect(
      (tpls.body.templates as Array<{ name: string }>).some((t) =>
        t.name.includes("__DINACHARI_GUIDED_PLAN__")
      )
    ).toBe(false);

    // Fetch persisted plan
    const fetched = await request(app).get("/api/workouts/plan").set("Cookie", cookieHeader);
    expect(fetched.status).toBe(200);
    expect(fetched.body.plan.preferences.equipmentAccess).toBe("HOME_DUMBBELLS");

    // Auto-log guided workout completion
    const activeDay = fetched.body.plan.days.find((d: { isRestDay: boolean }) => !d.isRestDay);
    const completed = await request(app)
      .post("/api/workouts/guided-complete")
      .set("Cookie", cookieHeader)
      .set("Origin", testEnv.APP_URL)
      .set("X-CSRF-Token", csrf)
      .send({
        date: "2026-12-05",
        title: activeDay.title,
        category: activeDay.category,
        durationMinutes: 24,
        clientRequestId: "guided-test-run-1",
        exercises: activeDay.exercises.slice(0, 2).map((ex: { name: string; category: string; metricType: string; sets: number; reps: number | null; durationSeconds: number | null }) => ({
          name: ex.name,
          category: ex.category,
          metricType: ex.metricType,
          sets: [
            { setNumber: 1, reps: ex.reps ?? null, weightKg: null, durationSeconds: ex.durationSeconds ?? null },
          ],
        })),
      });
    expect(completed.status).toBe(201);
    expect(completed.body.workout.title).toBe(activeDay.title);
  });
});
