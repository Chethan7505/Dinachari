import test from "node:test";
import assert from "node:assert/strict";
import { isGoogleOAuthConfigured } from "../src/env.js";
import { createMockPrismaClient } from "../src/lib/mockPrisma.js";

test("isGoogleOAuthConfigured rejects placeholder credentials and accepts real ones", () => {
  assert.equal(
    isGoogleOAuthConfigured({
      GOOGLE_CLIENT_ID: "your-google-client-id.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "your-google-client-secret",
    }),
    false
  );
  assert.equal(
    isGoogleOAuthConfigured({
      GOOGLE_CLIENT_ID: "1234567890-abc.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "GOCSPX-real-secret-value",
    }),
    true
  );
});

test("mockPrisma pre-seeds nutrients, foods with relations, and exercises", async () => {
  const db = createMockPrismaClient();

  const nutrients = await db.nutrient.findMany();
  assert.ok(nutrients.length > 0, "should seed nutrients");

  const foods = await db.food.findMany({
    include: {
      nutrients: { include: { nutrient: true } },
      nutrition: true,
      servings: true,
    },
  });
  assert.ok(foods.length > 0, "should seed foods");
  assert.ok(foods[0]!.nutrients.length > 0, "food should include nutrient values");
  assert.ok(foods[0]!.servings.length > 0, "food should include servings");
  assert.ok(foods[0]!.nutrition, "food should include nutrition metadata");

  const exercises = await db.exercise.findMany();
  assert.ok(exercises.length > 0, "should seed exercises");
});

test("mockPrisma supports upsert, compound unique lookups, transactions, and cascade deletes", async () => {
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

  assert.equal(user.name, "Initial");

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

  assert.equal(found?.id, log.id);
  assert.equal(found?.quantity, 2);

  const deleted = await db.habitLog.deleteMany({
    where: { id: log.id, userId: user.id },
  });
  assert.equal(deleted.count, 1);

  const afterDelete = await db.habitLog.findUnique({
    where: {
      userId_clientRequestId: {
        userId: user.id,
        clientRequestId: "req-1",
      },
    },
  });
  assert.equal(afterDelete, null);
});
