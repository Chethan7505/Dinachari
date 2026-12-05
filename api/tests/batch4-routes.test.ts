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

describe("Batch 4 API routes & cross-user authorization", () => {
  it("supports life modes, custom habits, diet packs, skip context tags, weekly reflections, custom water presets, and cross-user isolation", async () => {
    const db = createMockPrismaClient() as unknown as PrismaClient;

    const appA = createApp({
      env: testEnv,
      db,
      oidc: makeOidc({
        sub: "sub-b4-ananya",
        email: "ananya@example.com",
        name: "Ananya",
      }),
    });
    const ananya = await signInAndGetCookies(appA);

    // 1. Activate Exam / Busy week life mode
    const createModeRes = await request(appA)
      .post("/api/life-modes")
      .set("Cookie", ananya.cookieHeader)
      .set("X-CSRF-Token", ananya.csrf)
      .send({
        mode: "EXAM_WEEK",
        pauseReminders: true,
        softenTargets: true,
        note: "Semester exams",
      });
    expect(createModeRes.status).toBe(201);
    const modeId = createModeRes.body.activeMode.id as string;
    expect(createModeRes.body.activeMode.mode).toBe("EXAM_WEEK");

    // Verify activeLifeMode appears on home-summary
    const home1 = await request(appA)
      .get("/api/home-summary")
      .set("Cookie", ananya.cookieHeader);
    expect(home1.status).toBe(200);
    expect(home1.body.dashboard.activeLifeMode?.id).toBe(modeId);

    // 2. Customize water presets via PATCH /api/profile
    const presetRes = await request(appA)
      .patch("/api/profile")
      .set("Cookie", ananya.cookieHeader)
      .set("X-CSRF-Token", ananya.csrf)
      .send({ waterPresetsMl: [250, 750, 1000], dietType: "VEGETARIAN" });
    expect(presetRes.status).toBe(200);
    expect(presetRes.body.profile.waterPresetsMl).toEqual([250, 750, 1000]);

    const dashAfterPreset = await request(appA)
      .get("/api/dashboard")
      .set("Cookie", ananya.cookieHeader);
    expect(dashAfterPreset.status).toBe(200);
    expect(dashAfterPreset.body.hydration.presetsMl).toEqual([250, 750, 1000]);

    // 3. Create custom habit, pause & restore it, and apply diet-aware habit pack
    const createHabitRes = await request(appA)
      .post("/api/habits")
      .set("Cookie", ananya.cookieHeader)
      .set("X-CSRF-Token", ananya.csrf)
      .send({ label: "10 min stretch", kind: "DAILY", targetCount: 1 });
    expect(createHabitRes.status).toBe(201);
    const customKey = createHabitRes.body.habit.key as string;
    expect(createHabitRes.body.habit.isCustom).toBe(true);

    const pauseRes = await request(appA)
      .patch(`/api/habits/${customKey}`)
      .set("Cookie", ananya.cookieHeader)
      .set("X-CSRF-Token", ananya.csrf)
      .send({ isActive: false });
    expect(pauseRes.status).toBe(200);
    expect(pauseRes.body.habit.isActive).toBe(false);

    const dietPackRes = await request(appA)
      .post("/api/habits/apply-diet-pack")
      .set("Cookie", ananya.cookieHeader)
      .set("X-CSRF-Token", ananya.csrf);
    expect(dietPackRes.status).toBe(200);
    expect(dietPackRes.body.dietType).toBe("VEGETARIAN");
    expect(dietPackRes.body.updatedKeys).toContain("chicken_or_fish");

    // 4. Tag a habit skip context and verify it appears in weekly reflection patterns
    const skipRes = await request(appA)
      .post("/api/habits/fruits/skip-context")
      .set("Cookie", ananya.cookieHeader)
      .set("X-CSRF-Token", ananya.csrf)
      .send({ reasonTag: "OUT_OF_STOCK", note: "Bananas finished" });
    expect(skipRes.status).toBe(201);
    expect(skipRes.body.context.reasonLabel).toBe("Out of stock");

    const refGet = await request(appA)
      .get("/api/reflections/weekly")
      .set("Cookie", ananya.cookieHeader);
    expect(refGet.status).toBe(200);
    expect(refGet.body.lifeModesThisWeek.length).toBeGreaterThanOrEqual(1);
    expect(refGet.body.patterns.recurringContexts[0]?.reasonTag).toBe("OUT_OF_STOCK");

    // Save weekly reflection notes
    const refPut = await request(appA)
      .put("/api/reflections/weekly")
      .set("Cookie", ananya.cookieHeader)
      .set("X-CSRF-Token", ananya.csrf)
      .send({
        weekStartDate: refGet.body.weekStart,
        highlight: "Drank water steadily",
        blockerNote: "Busy labs",
        nextWeekFocus: "Keep peanuts stocked",
      });
    expect(refPut.status).toBe(200);
    expect(refPut.body.reflection.highlight).toBe("Drank water steadily");

    // Clear skip context
    const clearSkip = await request(appA)
      .delete("/api/habits/fruits/skip-context")
      .set("Cookie", ananya.cookieHeader)
      .set("X-CSRF-Token", ananya.csrf);
    expect(clearSkip.status).toBe(200);

    // 5. Cross-user isolation: Vikram cannot end Ananya's life mode or read her reflection
    const appB = createApp({
      env: testEnv,
      db,
      oidc: makeOidc({
        sub: "sub-b4-vikram",
        email: "vikram@example.com",
        name: "Vikram",
      }),
    });
    const vikram = await signInAndGetCookies(appB);

    const crossDeleteMode = await request(appB)
      .delete(`/api/life-modes/${modeId}`)
      .set("Cookie", vikram.cookieHeader)
      .set("X-CSRF-Token", vikram.csrf);
    expect(crossDeleteMode.status).toBe(404);

    const vikramRef = await request(appB)
      .get("/api/reflections/weekly")
      .set("Cookie", vikram.cookieHeader);
    expect(vikramRef.status).toBe(200);
    expect(vikramRef.body.reflection).toBeNull();
    expect(vikramRef.body.lifeModesThisWeek).toEqual([]);

    // Ananya can end her own life mode
    const endModeRes = await request(appA)
      .delete(`/api/life-modes/${modeId}`)
      .set("Cookie", ananya.cookieHeader)
      .set("X-CSRF-Token", ananya.csrf);
    expect(endModeRes.status).toBe(200);
  });

  it("tracks workout PR hints, supplement bottle refills + grocery bridge, and gentle weight checkpoints", async () => {
    const db = createMockPrismaClient() as unknown as PrismaClient;

    const app = createApp({
      env: testEnv,
      db,
      oidc: makeOidc({
        sub: "sub-b4-rohan",
        email: "rohan@example.com",
        name: "Rohan",
      }),
    });
    const rohan = await signInAndGetCookies(app);

    // 1. Log a completed strength workout and check PR hints + dashboard exercisePrs
    const exRes = await request(app)
      .get("/api/exercises")
      .set("Cookie", rohan.cookieHeader);
    expect(exRes.status).toBe(200);
    const pushups = (exRes.body.exercises as Array<{ id: string; name: string }>).find(
      (e) => e.name === "Push-ups"
    )!;

    const wkRes = await request(app)
      .post("/api/workouts")
      .set("Cookie", rohan.cookieHeader)
      .set("X-CSRF-Token", rohan.csrf)
      .send({
        title: "Hostel Upper",
        category: "STRENGTH",
        durationMinutes: 30,
        status: "COMPLETED",
        clientRequestId: "wk-b4-1",
        exercises: [
          {
            exerciseId: pushups.id,
            sets: [
              { setNumber: 1, reps: 15 },
              { setNumber: 2, reps: 18 },
            ],
          },
        ],
      });
    expect(wkRes.status).toBe(201);

    const hintsRes = await request(app)
      .get("/api/workouts/exercise-hints")
      .set("Cookie", rohan.cookieHeader);
    expect(hintsRes.status).toBe(200);
    expect(hintsRes.body.byExerciseId[pushups.id]?.bestReps).toBe(18);
    expect(hintsRes.body.byExerciseId[pushups.id]?.prSummary).toBe("18 reps");

    const wkDash = await request(app)
      .get("/api/workouts/dashboard")
      .set("Cookie", rohan.cookieHeader);
    expect(wkDash.status).toBe(200);
    expect(wkDash.body.exercisePrs.length).toBeGreaterThanOrEqual(1);

    // 2. Supplement bottle refill countdown, auto-decrement on TAKEN, restore on DELETE, and 1-tap grocery bridge
    const suppRes = await request(app)
      .post("/api/supplements")
      .set("Cookie", rohan.cookieHeader)
      .set("X-CSRF-Token", rohan.csrf)
      .send({
        name: "Vitamin D3",
        form: "CAPSULE",
        servingSize: "1 capsule",
        servingsRemaining: 10,
        lowStockThreshold: 12,
        linkedGroceryName: "Vitamin D3 60k bottle",
        ingredients: [{ name: "Vitamin D3", amount: 1000, unit: "IU" }],
        schedule: {
          doseQuantity: 1,
          doseUnit: "capsule",
          frequency: "DAILY",
          scheduledTime: "09:00",
        },
      });
    expect(suppRes.status).toBe(201);
    const suppId = suppRes.body.supplement.id as string;
    const schedId = suppRes.body.supplement.schedules[0].id as string;
    expect(suppRes.body.supplement.servingsRemaining).toBe(10);

    // Log TAKEN intake -> decrements servingsRemaining from 10 to 9
    const takeRes = await request(app)
      .post("/api/supplement-intakes")
      .set("Cookie", rohan.cookieHeader)
      .set("X-CSRF-Token", rohan.csrf)
      .send({
        supplementId: suppId,
        scheduleId: schedId,
        quantity: 1,
        unit: "capsule",
        status: "TAKEN",
        clientRequestId: "sup-take-1",
      });
    expect(takeRes.status).toBe(201);
    const intakeId = takeRes.body.intake.id as string;

    const suppList1 = await request(app)
      .get("/api/supplements")
      .set("Cookie", rohan.cookieHeader);
    expect(suppList1.status).toBe(200);
    expect(suppList1.body.supplements[0].servingsRemaining).toBe(9);
    expect(suppList1.body.supplements[0].refillStatus.isLowStock).toBe(true);

    const suppDash1 = await request(app)
      .get("/api/supplements/dashboard")
      .set("Cookie", rohan.cookieHeader);
    expect(suppDash1.status).toBe(200);
    expect(suppDash1.body.lowStockSupplements.length).toBe(1);

    // Delete intake -> restores servingsRemaining back to 10
    const delIntake = await request(app)
      .delete(`/api/supplement-intakes/${intakeId}`)
      .set("Cookie", rohan.cookieHeader)
      .set("X-CSRF-Token", rohan.csrf);
    expect(delIntake.status).toBe(200);

    const suppList2 = await request(app)
      .get("/api/supplements")
      .set("Cookie", rohan.cookieHeader);
    expect(suppList2.body.supplements[0].servingsRemaining).toBe(10);

    // 1-tap Add to grocery (duplicate-safe)
    const addGroc1 = await request(app)
      .post(`/api/supplements/${suppId}/add-to-grocery`)
      .set("Cookie", rohan.cookieHeader)
      .set("X-CSRF-Token", rohan.csrf);
    expect(addGroc1.status).toBe(201);
    expect(addGroc1.body.alreadyPending).toBe(false);
    expect(addGroc1.body.groceryItem.name).toBe("Vitamin D3 60k bottle");

    const addGroc2 = await request(app)
      .post(`/api/supplements/${suppId}/add-to-grocery`)
      .set("Cookie", rohan.cookieHeader)
      .set("X-CSRF-Token", rohan.csrf);
    expect(addGroc2.status).toBe(200);
    expect(addGroc2.body.alreadyPending).toBe(true);

    // Cross-user isolation on supplement add-to-grocery
    const appOther = createApp({
      env: testEnv,
      db,
      oidc: makeOidc({
        sub: "sub-b4-other",
        email: "other@example.com",
        name: "Other",
      }),
    });
    const other = await signInAndGetCookies(appOther);
    const crossGroc = await request(appOther)
      .post(`/api/supplements/${suppId}/add-to-grocery`)
      .set("Cookie", other.cookieHeader)
      .set("X-CSRF-Token", other.csrf);
    expect(crossGroc.status).toBe(404);

    // 3. Gentle weight checkpoints on GET /api/weight
    await request(app)
      .patch("/api/profile")
      .set("Cookie", rohan.cookieHeader)
      .set("X-CSRF-Token", rohan.csrf)
      .send({ goalDirection: "GAIN" });

    const targetWeightRes = await request(app)
      .put("/api/targets/WEIGHT_KG")
      .set("Cookie", rohan.cookieHeader)
      .set("X-CSRF-Token", rohan.csrf)
      .send({ value: 62, unit: "kg" });
    expect(targetWeightRes.status).toBe(201);

    await request(app)
      .post("/api/weight")
      .set("Cookie", rohan.cookieHeader)
      .set("X-CSRF-Token", rohan.csrf)
      .send({ weightKg: 57.5, clientRequestId: "w-b4-1" });

    const weightRes = await request(app)
      .get("/api/weight")
      .set("Cookie", rohan.cookieHeader);
    expect(weightRes.status).toBe(200);
    expect(weightRes.body.weightCheckpoints.mode).toBe("GAIN_STEPS");
    expect(weightRes.body.weightCheckpoints.checkpoints.length).toBeGreaterThan(0);
  });
});
