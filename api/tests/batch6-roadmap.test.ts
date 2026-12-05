import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import {
  addDaysIso,
  computeAutoGroceryList,
  getMondayOfWeekIso,
} from "../src/domain/mealPlanner.js";
import { evaluateMilestones, suggestWeightCheckpoints } from "../src/domain/milestones.js";
import type { AppEnv } from "../src/env.js";
import { createMockPrismaClient } from "../src/lib/mockPrisma.js";
import { mockOidcProvider } from "../src/lib/oidc.js";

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

async function signInMockUser(app: ReturnType<typeof createApp>) {
  const agent = request.agent(app);
  const authStart = await agent.get("/api/auth/google");
  const loc = authStart.headers["location"] as string;
  const state = new URL(loc, "http://localhost:3000").searchParams.get("state")!;
  const cb = await agent.get(`/api/auth/google/callback?code=mock-code&state=${state}`);
  const setCookies = cb.headers["set-cookie"] as unknown as string[] | undefined;
  const csrfCookie =
    setCookies
      ?.find((c) => c.startsWith("dinachari_csrf="))
      ?.split(";")[0]
      ?.split("=")[1] ?? "";
  const me = await agent.get("/api/auth/me");
  return { agent, csrfCookie, userId: me.body.user.id as string };
}

describe("Batch 6 roadmap domain & API tests (P10, P11, P07, P20)", () => {
  it("P10: evaluates 7-day rolling weight checkpoints and strength PRs, and suppresses weight suggestions when specialisedNeedsFlag is true", () => {
    const evaluated = evaluateMilestones({
      milestones: [
        {
          id: "m1",
          kind: "WEIGHT",
          title: "Reach 62 kg",
          exerciseId: null,
          exerciseName: null,
          targetValue: 62,
          unit: "kg",
          startValue: 60,
          achievedAt: null,
          notes: null,
          createdAt: "2026-12-01T00:00:00.000Z",
        },
        {
          id: "m2",
          kind: "STRENGTH",
          title: "First 20 push-ups",
          exerciseId: "ex-pushup",
          exerciseName: "Push-up",
          targetValue: 20,
          unit: "reps",
          startValue: 0,
          achievedAt: null,
          notes: null,
          createdAt: "2026-12-01T00:00:00.000Z",
        },
      ],
      rolling7DayWeightKg: 61.0,
      latestWeightKg: 62.5, // single-day spike should NOT trigger completion when 7-day avg is 61.0
      exerciseBestById: new Map([["ex-pushup", { bestWeightKg: null, bestReps: 22 }]]),
    });

    expect(evaluated[0]?.progressPct).toBe(50);
    expect(evaluated[0]?.isReachedByData).toBe(false);
    expect(evaluated[1]?.progressPct).toBe(100);
    expect(evaluated[1]?.isReachedByData).toBe(true);

    // Gentle weight checkpoints for GAIN
    const suggestions = suggestWeightCheckpoints({
      rolling7DayWeightKg: 58,
      targetWeightKg: 63,
      goalDirection: "GAIN",
      specialisedNeedsFlag: false,
    });
    expect(suggestions.map((s) => s.targetValue)).toEqual([60, 62, 63]);

    // Suppressed when specialisedNeedsFlag = true or goalDirection = LOSE
    expect(
      suggestWeightCheckpoints({
        rolling7DayWeightKg: 58,
        targetWeightKg: 63,
        goalDirection: "GAIN",
        specialisedNeedsFlag: true,
      })
    ).toEqual([]);
    expect(
      suggestWeightCheckpoints({
        rolling7DayWeightKg: 70,
        targetWeightKg: 65,
        goalDirection: "LOSE",
        specialisedNeedsFlag: false,
      })
    ).toEqual([]);
  });

  it("P10 API: creates, lists, toggles achieved, and soft-deletes milestones", async () => {
    const mockDb = createMockPrismaClient();
    const app = createApp({ db: mockDb, oidc: mockOidcProvider, env: testEnv });
    const { agent, csrfCookie } = await signInMockUser(app);

    const created = await agent
      .post("/api/milestones")
      .set("Origin", "http://localhost:3000")
      .set("X-CSRF-Token", csrfCookie)
      .send({
        kind: "WEIGHT",
        title: "Reach 62 kg (7-day avg)",
        targetValue: 62,
        unit: "kg",
        startValue: 60,
      });

    expect(created.status).toBe(201);
    const id = created.body.milestone.id as string;

    const listed = await agent.get("/api/milestones");
    expect(listed.status).toBe(200);
    expect(listed.body.milestones).toHaveLength(1);
    expect(listed.body.milestones[0].title).toBe("Reach 62 kg (7-day avg)");

    const patched = await agent
      .patch(`/api/milestones/${id}`)
      .set("Origin", "http://localhost:3000")
      .set("X-CSRF-Token", csrfCookie)
      .send({ achieved: true });
    expect(patched.status).toBe(200);
    expect(patched.body.milestone.achievedAt).toBeTruthy();

    const deleted = await agent
      .delete(`/api/milestones/${id}`)
      .set("Origin", "http://localhost:3000")
      .set("X-CSRF-Token", csrfCookie);
    expect(deleted.status).toBe(200);

    const afterDelete = await agent.get("/api/milestones");
    expect(afterDelete.body.milestones).toHaveLength(0);
  });

  it("P11 API: reads defaults and saves per-weekday routine & quiet-hours schedules", async () => {
    const mockDb = createMockPrismaClient();
    const app = createApp({ db: mockDb, oidc: mockOidcProvider, env: testEnv });
    const { agent, csrfCookie } = await signInMockUser(app);

    const initial = await agent.get("/api/notifications/weekday-schedules");
    expect(initial.status).toBe(200);
    expect(initial.body.schedules).toHaveLength(7);

    const updated = await agent
      .put("/api/notifications/weekday-schedules")
      .set("Origin", "http://localhost:3000")
      .set("X-CSRF-Token", csrfCookie)
      .send({
        schedules: [
          {
            dayOfWeek: 0,
            wakeTime: "06:30",
            sleepTime: "22:30",
            quietStart: "22:00",
            quietEnd: "06:30",
            isWorkoutDay: true,
          },
          {
            dayOfWeek: 6,
            wakeTime: "08:30",
            sleepTime: "23:45",
            quietStart: "23:30",
            quietEnd: "08:30",
            isWorkoutDay: false,
          },
        ],
      });

    expect(updated.status).toBe(200);
    expect(updated.body.schedules[0].quietStart).toBe("22:00");
    expect(updated.body.schedules[6].wakeTime).toBe("08:30");
    expect(updated.body.schedules[6].isWorkoutDay).toBe(false);
  });

  it("P07 domain: aggregates weekly needs, subtracts pantry stock (kg->g / L->ml), and estimates ₹ cost", () => {
    expect(getMondayOfWeekIso("2026-12-05")).toBe("2026-11-30");
    expect(addDaysIso("2026-11-30", 6)).toBe("2026-12-06");

    const result = computeAutoGroceryList({
      needs: [
        { foodId: "f-oats", name: "Rolled Oats", category: "GRAIN", neededBasisAmount: 700, basisUnit: "g" },
        { foodId: "f-oats", name: "Rolled Oats", category: "GRAIN", neededBasisAmount: 500, basisUnit: "g" },
        { foodId: "f-milk", name: "Toned Milk", category: "DAIRY", neededBasisAmount: 2000, basisUnit: "ml" },
      ],
      pantry: [
        { inventoryItemId: "inv-1", foodId: "f-oats", name: "Rolled Oats", unit: "kg", currentStock: 0.5, unitToBasisFactor: null },
        { inventoryItemId: "inv-2", foodId: "f-milk", name: "Toned Milk", unit: "L", currentStock: 2, unitToBasisFactor: null },
      ],
      recentExpenses: [
        { itemName: "Rolled Oats", amountInr: 185, logDate: "2026-11-28" },
      ],
    });

    // Milk is fully covered by 2 L in pantry -> excluded; Oats needs 1200g - 500g = 700g
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.name).toBe("Rolled Oats");
    expect(result.items[0]?.toBuyQuantity).toBe(700);
    expect(result.items[0]?.estimatedCostInr).toBe(185);
    expect(result.totalEstimatedCostInr).toBe(185);
  });

  it("P07 API: creates weekly meal plan entries, copies a week, and previews/confirms auto grocery list", async () => {
    const mockDb = createMockPrismaClient();
    const app = createApp({ db: mockDb, oidc: mockOidcProvider, env: testEnv });
    const { agent, csrfCookie, userId } = await signInMockUser(app);

    // Seed a food + default serving in mockDb
    const food = await mockDb.food.create({
      data: {
        ownerUserId: userId,
        name: "Paneer Cubes",
        category: "DAIRY",
        dietType: "VEG",
        basis: "G",
        isActive: true,
      },
    });
    await mockDb.foodServing.create({
      data: {
        foodId: food.id,
        label: "100 g",
        amountInBasis: 100,
        isDefault: true,
      },
    });
    const foodId = food.id;

    const created = await agent
      .post("/api/meal-plans")
      .set("Origin", "http://localhost:3000")
      .set("X-CSRF-Token", csrfCookie)
      .send({
        planDate: "2026-11-30",
        mealType: "DINNER",
        foodId,
        quantity: 2,
        unitLabel: "100 g",
      });
    expect(created.status).toBe(201);

    const preview = await agent
      .post("/api/meal-plans/generate-groceries")
      .set("Origin", "http://localhost:3000")
      .set("X-CSRF-Token", csrfCookie)
      .send({ weekStart: "2026-11-30", mode: "preview" });
    expect(preview.status).toBe(200);
    expect(preview.body.items).toHaveLength(1);
    expect(preview.body.items[0].toBuyQuantity).toBe(200);

    const confirmed = await agent
      .post("/api/meal-plans/generate-groceries")
      .set("Origin", "http://localhost:3000")
      .set("X-CSRF-Token", csrfCookie)
      .send({ weekStart: "2026-11-30", mode: "confirm" });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.createdCount).toBe(1);

    const copied = await agent
      .post("/api/meal-plans/copy-week")
      .set("Origin", "http://localhost:3000")
      .set("X-CSRF-Token", csrfCookie)
      .send({ sourceWeekStart: "2026-11-30", targetWeekStart: "2026-12-07" });
    expect(copied.status).toBe(200);
    expect(copied.body.copiedCount).toBe(1);

    const nextWeek = await agent.get("/api/meal-plans?weekStart=2026-12-07");
    expect(nextWeek.status).toBe(200);
    expect(nextWeek.body.entries).toHaveLength(1);
    expect(nextWeek.body.entries[0].planDate).toBe("2026-12-07");
  });

  it("P20 API: performs granular data cleanup of AI logs without affecting user account or other data", async () => {
    const mockDb = createMockPrismaClient();
    const app = createApp({ db: mockDb, oidc: mockOidcProvider, env: testEnv });
    const { agent, csrfCookie, userId } = await signInMockUser(app);

    await mockDb.aiUsageLog.create({
      data: {
        userId,
        logDate: new Date("2026-12-01T00:00:00.000Z"),
        requestType: "TEXT_ESTIMATE",
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        status: "SUCCESS",
      },
    });
    await mockDb.weightEntry.create({
      data: {
        userId,
        logDate: new Date("2026-12-01T00:00:00.000Z"),
        measuredAt: new Date("2026-12-01T07:00:00.000Z"),
        weightKg: 65,
        clientRequestId: "test-weight-cleanup-1",
      },
    });

    const cleanup = await agent
      .post("/api/account/cleanup")
      .set("Origin", "http://localhost:3000")
      .set("X-CSRF-Token", csrfCookie)
      .send({ target: "ai_usage_logs" });

    expect(cleanup.status).toBe(200);
    expect(cleanup.body.deletedCount).toBe(1);

    const remainingWeights = await mockDb.weightEntry.findMany({ where: { userId } });
    expect(remainingWeights).toHaveLength(1);
  });
});
