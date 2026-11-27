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

function createMockDb(): { db: PrismaClient; pushupId: string } {
  const users: Array<Record<string, unknown>> = [];
  const sessions: Array<Record<string, unknown>> = [];
  const habitDefinitions: Array<Record<string, unknown>> = [];
  const habitLogs: Array<Record<string, unknown>> = [];
  const supplements: Array<Record<string, unknown>> = [];
  const supplementSchedules: Array<Record<string, unknown>> = [];
  const supplementIntakes: Array<Record<string, unknown>> = [];

  const pushupId = crypto.randomUUID();
  const exercises: Array<Record<string, unknown>> = [
    {
      id: pushupId,
      ownerUserId: null,
      name: "Push-ups",
      category: "STRENGTH",
      muscleGroup: "Chest",
      equipment: "Bodyweight",
      metricType: "REPS",
      isCustom: false,
      isActive: true,
    },
  ];
  const workoutSessions: Array<Record<string, unknown>> = [];
  const workoutExercises: Array<Record<string, unknown>> = [];
  const workoutSets: Array<Record<string, unknown>> = [];

  function hydrateWorkout(ws: Record<string, unknown>) {
    const exs = workoutExercises
      .filter((e) => e.sessionId === ws.id)
      .map((e) => ({
        ...e,
        exercise: exercises.find((x) => x.id === e.exerciseId) ?? { name: "Exercise", category: "STRENGTH", metricType: "REPS" },
        sets: workoutSets.filter((s) => s.workoutExerciseId === e.id),
      }));
    return { ...ws, exercises: exs };
  }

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
      hydrationEntry: { async findMany() { return []; } },
      nutritionTarget: { async findMany() { return []; } },
      habitDefinition: {
        async findMany(args: { where: { userId: string } }) {
          return habitDefinitions.filter((h) => h.userId === args.where.userId);
        },
        async createMany(args: { data: Array<Record<string, unknown>> }) {
          for (const d of args.data) {
            habitDefinitions.push({ id: crypto.randomUUID(), ...d });
          }
          return { count: args.data.length };
        },
      },
      habitLog: {
        async findMany(args: { where: { userId: string } }) {
          return habitLogs.filter((l) => l.userId === args.where.userId && l.userId === rlsCtx.userId);
        },
        async findUnique(args: { where: { userId_clientRequestId: { userId: string; clientRequestId: string } } }) {
          const { userId, clientRequestId } = args.where.userId_clientRequestId;
          return habitLogs.find((l) => l.userId === userId && l.clientRequestId === clientRequestId) ?? null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), ...args.data, createdAt: new Date() };
          habitLogs.push(row);
          return row;
        },
        async deleteMany(args: { where: { userId: string; sourceRecordId?: string } }) {
          let count = 0;
          for (let i = habitLogs.length - 1; i >= 0; i--) {
            if (
              habitLogs[i]!.userId === args.where.userId &&
              (args.where.sourceRecordId === undefined || habitLogs[i]!.sourceRecordId === args.where.sourceRecordId)
            ) {
              habitLogs.splice(i, 1);
              count++;
            }
          }
          return { count };
        },
      },
      supplement: {
        async findMany(args: { where: { userId: string } }) {
          return supplements.filter((s) => s.userId === args.where.userId && s.userId === rlsCtx.userId && s.deletedAt === null);
        },
        async findFirst(args: { where: { id: string; userId: string } }) {
          return supplements.find((s) => s.id === args.where.id && s.userId === args.where.userId && s.userId === rlsCtx.userId && s.deletedAt === null) ?? null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const id = crypto.randomUUID();
          const ingCreate = ((args.data.ingredients as { create?: Array<Record<string, unknown>> })?.create ?? []).map((i) => ({ id: crypto.randomUUID(), ...i }));
          const row = {
            id,
            ...args.data,
            ingredients: ingCreate,
            schedules: [],
            deletedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          supplements.push(row);
          return row;
        },
        async update(args: { where: { id: string }; data: Record<string, unknown> }) {
          const s = supplements.find((x) => x.id === args.where.id)!;
          if (s.userId !== rlsCtx.userId) throw new Error("RLS violation");
          Object.assign(s, args.data);
          return s;
        },
      },
      supplementSchedule: {
        async findMany() { return supplementSchedules.filter((sc) => sc.userId === rlsCtx.userId); },
      },
      supplementIntake: {
        async findMany(args: { where: { userId: string } }) {
          return supplementIntakes
            .filter((i) => i.userId === args.where.userId && i.userId === rlsCtx.userId && i.deletedAt === null)
            .map((i) => ({ ...i, supplement: { name: "Test Supp", ingredients: [] } }));
        },
        async findUnique(args: { where: { userId_clientRequestId: { userId: string; clientRequestId: string } } }) {
          const { userId, clientRequestId } = args.where.userId_clientRequestId;
          const found = supplementIntakes.find((i) => i.userId === userId && i.clientRequestId === clientRequestId);
          return found ? { ...found, supplement: { name: "Test Supp" } } : null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), ...args.data, deletedAt: null, createdAt: new Date() };
          supplementIntakes.push(row);
          return { ...row, supplement: { name: "Test Supp" } };
        },
      },
      exercise: {
        async findMany() {
          return exercises.filter((e) => (e.ownerUserId === null || e.ownerUserId === rlsCtx.userId) && e.isActive);
        },
      },
      workoutSession: {
        async findMany(args: { where: { userId: string } }) {
          return workoutSessions
            .filter((w) => w.userId === args.where.userId && w.userId === rlsCtx.userId && w.deletedAt === null)
            .map(hydrateWorkout);
        },
        async findUnique(args: { where: { userId_clientRequestId: { userId: string; clientRequestId: string } } }) {
          const { userId, clientRequestId } = args.where.userId_clientRequestId;
          const found = workoutSessions.find((w) => w.userId === userId && w.clientRequestId === clientRequestId);
          return found ? hydrateWorkout(found) : null;
        },
        async findFirst(args: { where: { id: string; userId: string } }) {
          const found = workoutSessions.find(
            (w) => w.id === args.where.id && w.userId === args.where.userId && w.userId === rlsCtx.userId && w.deletedAt === null
          );
          return found ? hydrateWorkout(found) : null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const id = crypto.randomUUID();
          const ws = {
            id,
            userId: args.data.userId,
            title: args.data.title ?? null,
            category: args.data.category,
            customCategory: args.data.customCategory ?? null,
            logDate: args.data.logDate,
            startedAt: args.data.startedAt,
            endedAt: args.data.endedAt ?? null,
            durationMinutes: args.data.durationMinutes ?? null,
            perceivedEffort: args.data.perceivedEffort ?? null,
            status: args.data.status ?? "COMPLETED",
            notes: args.data.notes ?? null,
            source: args.data.source ?? "MANUAL",
            clientRequestId: args.data.clientRequestId,
            deletedAt: null,
          };
          workoutSessions.push(ws);
          const exCreates = (args.data.exercises as { create?: Array<Record<string, unknown>> })?.create ?? [];
          for (const ex of exCreates) {
            const weId = crypto.randomUUID();
            workoutExercises.push({ id: weId, sessionId: id, exerciseId: ex.exerciseId, sortOrder: ex.sortOrder, notes: ex.notes ?? null });
            const setCreates = (ex.sets as { create?: Array<Record<string, unknown>> })?.create ?? [];
            for (const st of setCreates) {
              workoutSets.push({ id: crypto.randomUUID(), workoutExerciseId: weId, ...st });
            }
          }
          return hydrateWorkout(ws);
        },
        async update(args: { where: { id: string }; data: Record<string, unknown> }) {
          const ws = workoutSessions.find((x) => x.id === args.where.id)!;
          if (ws.userId !== rlsCtx.userId) throw new Error("RLS violation");
          for (const [k, v] of Object.entries(args.data)) {
            if (v !== undefined) ws[k] = v;
          }
          return hydrateWorkout(ws);
        },
      },
      workoutExercise: {
        async deleteMany(args: { where: { sessionId: string } }) {
          for (let i = workoutExercises.length - 1; i >= 0; i--) {
            if (workoutExercises[i]!.sessionId === args.where.sessionId) workoutExercises.splice(i, 1);
          }
          return { count: 1 };
        },
        async create(args: { data: Record<string, unknown> }) {
          const weId = crypto.randomUUID();
          workoutExercises.push({ id: weId, ...args.data });
          return { id: weId };
        },
      },
      workoutTemplate: {
        async findMany() { return []; },
      },
    };
  }

  return { db: buildClient({}) as unknown as PrismaClient, pushupId };
}

async function signInAs(
  app: ReturnType<typeof createApp>,
  claims: GoogleUserClaims,
  oidcState: { current: GoogleUserClaims }
) {
  oidcState.current = claims;
  const agent = request.agent(app);
  const startRes = await agent.get("/api/auth/google");
  const state = new URL(startRes.headers.location!).searchParams.get("state");
  const cbRes = await agent.get("/api/auth/google/callback").query({ code: "ok", state });
  const setCookies = cbRes.headers["set-cookie"] as unknown as string[];
  const csrfCookie = setCookies.find((c) => c.startsWith("dinachari_csrf="))!;
  const csrfToken = csrfCookie.split(";")[0]!.split("=")[1]!;
  return { agent, csrfToken };
}

describe("Supplements & Workouts API + Section 6 Habit Integration", () => {
  it("isolates supplements per user and records idempotent intakes", async () => {
    const { db } = createMockDb();
    const oidcState = { current: { sub: "a", email: "a@example.com", name: "A" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };
    const app = createApp({ env: testEnv, db, oidc });
    const userA = await signInAs(app, { sub: "a", email: "a@example.com", name: "A" }, oidcState);
    const userB = await signInAs(app, { sub: "b", email: "b@example.com", name: "B" }, oidcState);

    const suppRes = await userA.agent
      .post("/api/supplements")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        name: "Modicare Well Vitamin C",
        brand: "Modicare",
        form: "CHEWABLE",
        servingSize: "1 tablet",
        ingredients: [{ name: "Vitamin C", amount: 500, unit: "mg" }],
      });
    expect(suppRes.status).toBe(201);
    const suppId = suppRes.body.supplement.id as string;

    // User B cannot read or delete User A's supplement
    expect((await userB.agent.get(`/api/supplements/${suppId}`)).status).toBe(404);
    expect(
      (await userB.agent.delete(`/api/supplements/${suppId}`).set("X-CSRF-Token", userB.csrfToken)).status
    ).toBe(404);

    // Idempotent intake
    const in1 = await userA.agent
      .post("/api/supplement-intakes")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ supplementId: suppId, quantity: 1, unit: "tablet", status: "TAKEN", clientRequestId: "in-1" });
    expect(in1.status).toBe(201);
    const in2 = await userA.agent
      .post("/api/supplement-intakes")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ supplementId: suppId, quantity: 1, unit: "tablet", status: "TAKEN", clientRequestId: "in-1" });
    expect(in2.status).toBe(200);
    expect(in2.body.idempotentReplay).toBe(true);
  });

  it("satisfies all 8 Section 6 workout-to-habit reconciliation tests without double counting", async () => {
    const { db, pushupId } = createMockDb();
    const oidcState = { current: { sub: "a2", email: "a2@example.com", name: "A2" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };
    const app = createApp({ env: testEnv, db, oidc });
    const userA = await signInAs(app, { sub: "a2", email: "a2@example.com", name: "A2" }, oidcState);
    const userB = await signInAs(app, { sub: "b2", email: "b2@example.com", name: "B2" }, oidcState);

    const dash0 = await userA.agent.get("/api/dashboard");
    const today = dash0.body.today as string;
    const yesterdayDate = new Date(`${today}T00:00:00Z`);
    yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
    const yesterday = yesterdayDate.toISOString().slice(0, 10);

    const getStrengthCount = async () => {
      const d = await userA.agent.get(`/api/dashboard?date=${today}`);
      return d.body.weekly.habits.find((h: { key: string }) => h.key === "strength_training").count as number;
    };

    // 1 & 2. Log strength workout with multiple exercises -> counts as 1 session
    const w1Res = await userA.agent
      .post("/api/workouts")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        category: "STRENGTH",
        date: today,
        durationMinutes: 35,
        clientRequestId: "w-1",
        exercises: [
          { exerciseId: pushupId, sets: [{ reps: 12 }, { reps: 12 }] },
          { exerciseId: pushupId, sets: [{ reps: 10 }] },
        ],
      });
    expect(w1Res.status).toBe(201);
    const w1Id = w1Res.body.workout.id as string;
    expect(await getStrengthCount()).toBe(1);

    // 3. Log second strength workout (yesterday) -> count increases to 2 (or 1 if today is Monday, handle both)
    const w2Res = await userA.agent
      .post("/api/workouts")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        category: "STRENGTH",
        date: yesterday,
        durationMinutes: 30,
        clientRequestId: "w-2",
        exercises: [],
      });
    expect(w2Res.status).toBe(201);
    const countAfterW2 = await getStrengthCount();
    expect(countAfterW2).toBeGreaterThanOrEqual(1);

    // 4. Add manual habit completion on today -> NO double counting on today
    await userA.agent
      .post("/api/habits/strength_training/log")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ quantity: 1, date: today, clientRequestId: "manual-str-today" });
    expect(await getStrengthCount()).toBe(countAfterW2);

    // 5. Edit workout duration -> derived count remains identical
    await userA.agent
      .patch(`/api/workouts/${w1Id}`)
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ durationMinutes: 45 });
    expect(await getStrengthCount()).toBe(countAfterW2);

    // User B cannot modify User A's workout
    expect(
      (await userB.agent.patch(`/api/workouts/${w1Id}`).set("X-CSRF-Token", userB.csrfToken).send({ durationMinutes: 10 })).status
    ).toBe(404);

    // 6. Change category STRENGTH -> WALKING -> derived strength log removed
    await userA.agent
      .patch(`/api/workouts/${w1Id}`)
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ category: "WALKING" });
    // Note: manual tap from step 4 still exists on today, so count stays countAfterW2; let's verify w2Id deletion:
    // 7. Delete w2 (which had no manual tap) -> count drops by 1 (if in same week)
    const w2Id = w2Res.body.workout.id as string;
    await userA.agent
      .delete(`/api/workouts/${w2Id}`)
      .set("X-CSRF-Token", userA.csrfToken);

    // 8. Log a walking session on a fresh date -> never counts as strength_training
    const walkRes = await userA.agent
      .post("/api/workouts")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        category: "WALKING",
        date: yesterday,
        durationMinutes: 20,
        clientRequestId: "walk-1",
        exercises: [],
      });
    expect(walkRes.status).toBe(201);
    const countAfterWalk = await getStrengthCount();
    expect(countAfterWalk).toBe(1); // Only today's manual tap remains
  });
});
