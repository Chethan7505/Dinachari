import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { computePeriodAnalytics } from "../src/domain/analytics.js";
import { parseWearableCsv } from "../src/domain/wearables.js";
import { createMockPrismaClient } from "../src/lib/mockPrisma.js";
import { mockOidcProvider } from "../src/lib/oidc.js";
import type { AppEnv } from "../src/env.js";

const testEnv: AppEnv = {
  NODE_ENV: "test",
  API_PORT: 3001,
  DATABASE_URL: "postgresql://user:pass@localhost:5432/dinachari",
  DIRECT_URL: "postgresql://user:pass@localhost:5432/dinachari",
  GOOGLE_CLIENT_ID: "test-client-id",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
  SESSION_SECRET: "test-session-secret-that-is-at-least-32-chars",
  APP_URL: "http://localhost:3000",
};

describe("Batch 5 roadmap domain & API tests (P14, P20, P25)", () => {
  it("P25: computes descriptive breakfast-vs-protein, workout-vs-hydration/energy, and outside-food patterns", () => {
    const summary = computePeriodAnalytics({
      period: "weekly",
      startDate: "2026-11-30",
      endDate: "2026-12-06",
      habits: [],
      habitLogs: [],
      hydrationEntries: [
        { logDate: "2026-11-30", amountMl: 3000 },
        { logDate: "2026-12-01", amountMl: 2800 },
        { logDate: "2026-12-02", amountMl: 1800 },
        { logDate: "2026-12-03", amountMl: 2000 },
      ],
      targets: {
        waterMl: 2500,
        proteinG: 110,
        fibreG: 25,
        kcal: 2200,
        weightKg: null,
        sleepMin: 480,
      },
      meals: [
        {
          logDate: "2026-11-30",
          mealType: "BREAKFAST",
          satisfaction: 4,
          fullness: 3,
          items: [{ nutrients: { protein_g: 120, energy_kcal: 2100 } }],
        },
        {
          logDate: "2026-12-01",
          mealType: "BREAKFAST",
          satisfaction: 4,
          fullness: 3,
          items: [{ nutrients: { protein_g: 100, energy_kcal: 2000 } }],
        },
        {
          logDate: "2026-12-02",
          mealType: "LUNCH",
          satisfaction: 3,
          fullness: 3,
          items: [{ nutrients: { protein_g: 60, energy_kcal: 1700 } }],
        },
        {
          logDate: "2026-12-03",
          mealType: "DINNER",
          satisfaction: 3,
          fullness: 3,
          items: [{ nutrients: { protein_g: 70, energy_kcal: 1800 } }],
        },
      ],
      weightEntries: [],
      sleepEntries: [],
      outdoorEntries: [],
      checkins: [
        { logDate: "2026-11-30", energy: 4, appetite: 4, moodOrWellness: 4 },
        { logDate: "2026-12-01", energy: 5, appetite: 4, moodOrWellness: 5 },
        { logDate: "2026-12-02", energy: 3, appetite: 3, moodOrWellness: 3 },
        { logDate: "2026-12-03", energy: 3, appetite: 3, moodOrWellness: 3 },
      ],
      supplementLogs: [],
      workoutSessions: [
        { logDate: "2026-11-30", category: "STRENGTH", durationMinutes: 45 },
        { logDate: "2026-12-01", category: "STRENGTH", durationMinutes: 40 },
      ],
      expenses: [
        { logDate: "2026-11-30", amountInr: 600, category: "GROCERIES" },
        { logDate: "2026-12-01", amountInr: 400, category: "EATING_OUT" },
      ],
      monthlyFoodBudgetInr: 5000,
      wasteEntries: [],
    });

    expect(summary.patterns.breakfastVsProtein.hasEnoughData).toBe(true);
    expect(summary.patterns.breakfastVsProtein.avgProteinWithBreakfastG).toBe(110);
    expect(summary.patterns.breakfastVsProtein.avgProteinWithoutBreakfastG).toBe(65);
    expect(summary.patterns.workoutVsHydrationAndEnergy.hasEnoughData).toBe(true);
    expect(summary.patterns.workoutVsHydrationAndEnergy.avgWaterOnWorkoutDaysMl).toBe(2900);
    expect(summary.patterns.workoutVsHydrationAndEnergy.avgWaterOnRestDaysMl).toBe(1900);
    expect(summary.patterns.workoutVsHydrationAndEnergy.avgEnergyOnWorkoutDays).toBe(4.5);
    expect(summary.patterns.outsideFoodSpendShare.outsideFoodPct).toBe(40);
  });

  it("P14: auto-detects Google Fit Takeout Daily activity metrics.csv and extracts walk & strength workouts", () => {
    const csv = [
      "Date,Step count,Distance (m),Calories (kcal),Average heart rate (bpm),Average weight (kg),Walking duration (ms),Strength training duration (ms)",
      "2026-12-01,9240,6850.5,410,72,68.4,1800000,2700000",
    ].join("\n");

    const parsed = parseWearableCsv(csv);
    expect(parsed.provider).toBe("HEALTH_CONNECT");
    expect(parsed.deviceName).toBe("Google Fit Takeout");
    expect(parsed.activitySummaries).toHaveLength(1);
    expect(parsed.activitySummaries[0]?.steps).toBe(9240);
    expect(parsed.weightEntries).toHaveLength(1);
    expect(parsed.weightEntries[0]?.weightKg).toBe(68.4);
    expect(parsed.workoutSessions).toHaveLength(2);
    expect(parsed.workoutSessions.map((w) => w.category)).toEqual(["WALKING", "STRENGTH"]);
    expect(parsed.workoutSessions[0]?.durationMinutes).toBe(30);
    expect(parsed.workoutSessions[1]?.durationMinutes).toBe(45);
  });

  it("P20: previews and idempotently restores a Dinachari JSON backup via POST /api/account/restore", async () => {
    const mockDb = createMockPrismaClient();
    const app = createApp({ db: mockDb, oidc: mockOidcProvider, env: testEnv });
    const agent = request.agent(app);

    const authStart = await agent.get("/api/auth/google");
    const loc = authStart.headers["location"] as string;
    const state = new URL(loc, "http://localhost:3000").searchParams.get("state")!;
    const cb = await agent.get(`/api/auth/google/callback?code=mock-code&state=${state}`);

    const setCookies = cb.headers["set-cookie"] as unknown as string[] | undefined;
    const csrfCookie = setCookies
      ?.find((c) => c.startsWith("dinachari_csrf="))
      ?.split(";")[0]
      ?.split("=")[1] ?? "";

    const backupPayload = {
      exportedAt: "2026-12-04T10:00:00.000Z",
      weightEntries: [
        { logDate: "2026-12-01", measuredAt: "2026-12-01T07:00:00.000Z", weightKg: 70.5 },
      ],
      hydrationEntries: [
        { logDate: "2026-12-01", amountMl: 500, clientRequestId: "backup-h-1" },
      ],
      expenseEntries: [
        { logDate: "2026-12-01", amountInr: 120, category: "GROCERY", itemName: "Eggs" },
      ],
      groceryListItems: [
        { name: "Oats", quantity: 1, unit: "kg", category: "GROCERY", status: "PENDING" },
      ],
    };

    const preview = await agent
      .post("/api/account/restore")
      .set("Origin", "http://localhost:3000")
      .set("X-CSRF-Token", csrfCookie)
      .send({ mode: "preview", backup: backupPayload });

    expect(preview.status).toBe(200);
    expect(preview.body.totalItems).toBe(4);

    const firstRestore = await agent
      .post("/api/account/restore")
      .set("Origin", "http://localhost:3000")
      .set("X-CSRF-Token", csrfCookie)
      .send({ mode: "restore", backup: backupPayload });

    expect(firstRestore.status).toBe(200);
    expect(firstRestore.body.totalRestored).toBe(4);
    expect(firstRestore.body.totalSkipped).toBe(0);

    // Second restore is 100% idempotent — skips duplicates cleanly
    const secondRestore = await agent
      .post("/api/account/restore")
      .set("Origin", "http://localhost:3000")
      .set("X-CSRF-Token", csrfCookie)
      .send({ mode: "restore", backup: backupPayload });

    expect(secondRestore.status).toBe(200);
    expect(secondRestore.body.totalRestored).toBe(0);
    expect(secondRestore.body.totalSkipped).toBe(4);
  });
});
