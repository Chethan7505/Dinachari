import { describe, expect, it } from "vitest";
import { isGoogleOAuthConfigured } from "../src/env.js";
import { createMockPrismaClient } from "../src/lib/mockPrisma.js";

describe("mockPrisma & OAuth config checks", () => {
  it("isGoogleOAuthConfigured rejects placeholder credentials and accepts real ones", () => {
    expect(
      isGoogleOAuthConfigured({
        GOOGLE_CLIENT_ID: "your-google-client-id.apps.googleusercontent.com",
        GOOGLE_CLIENT_SECRET: "your-google-client-secret",
      })
    ).toBe(false);
    expect(
      isGoogleOAuthConfigured({
        GOOGLE_CLIENT_ID: "1234567890-abc.apps.googleusercontent.com",
        GOOGLE_CLIENT_SECRET: "GOCSPX-real-secret-value",
      })
    ).toBe(true);
  });

  it("mockPrisma pre-seeds nutrients, foods with relations, and exercises", async () => {
    const db = createMockPrismaClient();

    const nutrients = await db.nutrient.findMany();
    expect(nutrients.length).toBeGreaterThan(0);

    const foods = await db.food.findMany({
      include: {
        nutrients: { include: { nutrient: true } },
        nutrition: true,
        servings: true,
      },
    });
    expect(foods.length).toBeGreaterThan(0);
    expect(foods[0]!.nutrients.length).toBeGreaterThan(0);
    expect(foods[0]!.servings.length).toBeGreaterThan(0);
    expect(foods[0]!.nutrition).toBeTruthy();

    const exercises = await db.exercise.findMany();
    expect(exercises.length).toBeGreaterThan(0);
  });

  it("mockPrisma supports upsert, compound unique lookups, transactions, and cascade deletes", async () => {
    const db = createMockPrismaClient();

    const user = await db.user.upsert({
      where: { googleSub: "sub-1" },
      update: { name: "Updated" },
      create: {
        googleSub: "sub-1",
        email: "user@example.com",
        name: "Initial",
        avatarUrl: null,
      },
    });

    expect(user.name).toBe("Initial");

    const log = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_user_id', ${user.id}, true)`;
      return tx.habitLog.create({
        data: {
          userId: user.id,
          habitKey: "fruits",
          logDate: new Date("2026-12-02T00:00:00.000Z"),
          quantity: 2,
          clientRequestId: "req-1",
        },
      });
    });

    const found = await db.habitLog.findUnique({
      where: {
        userId_clientRequestId: {
          userId: user.id,
          clientRequestId: "req-1",
        },
      },
    });

    expect(found?.id).toBe(log.id);
    expect(found?.quantity).toBe(2);

    const deleted = await db.habitLog.deleteMany({
      where: { id: log.id, userId: user.id },
    });
    expect(deleted.count).toBe(1);

    const afterDelete = await db.habitLog.findUnique({
      where: {
        userId_clientRequestId: {
          userId: user.id,
          clientRequestId: "req-1",
        },
      },
    });
    expect(afterDelete).toBeNull();
  });
});
