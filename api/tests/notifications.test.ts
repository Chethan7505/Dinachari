import crypto from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { AppEnv } from "../src/env.js";
import type { GoogleUserClaims, OidcProvider } from "../src/lib/oidc.js";
import type { WebPushProvider } from "../src/lib/push.js";
import { createReminderScheduler } from "../src/lib/scheduler.js";

const testEnv: AppEnv = {
  NODE_ENV: "test",
  API_PORT: 3001,
  DATABASE_URL: "postgresql://user:pass@localhost:5432/dinachari",
  DIRECT_URL: "postgresql://user:pass@localhost:5432/dinachari",
  GOOGLE_CLIENT_ID: "test-client-id",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
  SESSION_SECRET: "test-session-secret-that-is-at-least-32-chars",
  APP_URL: "http://localhost:5173",
  VAPID_PUBLIC_KEY: "test-vapid-public-key",
  VAPID_PRIVATE_KEY: "test-vapid-private-key",
  VAPID_SUBJECT: "mailto:test@example.com",
  CRON_SECRET: "super-secret-cron-token-123456",
};

function createMockDb(): PrismaClient {
  const users: Array<Record<string, unknown>> = [];
  const sessions: Array<Record<string, unknown>> = [];
  const preferences: Array<Record<string, unknown>> = [];
  const subscriptions: Array<Record<string, unknown>> = [];
  const reminders: Array<Record<string, unknown>> = [];
  const deliveries: Array<Record<string, unknown>> = [];
  const dailyReviews: Array<Record<string, unknown>> = [];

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
        async findMany() {
          return users.map((u) => ({ id: u.id }));
        },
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
      notificationPreference: {
        async findUnique(args: { where: { userId: string } }) {
          return preferences.find((p) => p.userId === args.where.userId && p.userId === rlsCtx.userId) ?? null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), quietHoursStart: null, quietHoursEnd: null, ...args.data };
          preferences.push(row);
          return row;
        },
        async update(args: { where: { userId: string }; data: Record<string, unknown> }) {
          const row = preferences.find((p) => p.userId === args.where.userId && p.userId === rlsCtx.userId)!;
          for (const [k, v] of Object.entries(args.data)) {
            if (v !== undefined) row[k] = v;
          }
          return row;
        },
      },
      pushSubscription: {
        async findMany(args: { where: { userId: string; isActive?: boolean } }) {
          return subscriptions.filter(
            (s) =>
              s.userId === args.where.userId &&
              s.userId === rlsCtx.userId &&
              (args.where.isActive === undefined || s.isActive === args.where.isActive)
          );
        },
        async findUnique(args: { where: { endpoint: string } }) {
          return subscriptions.find((s) => s.endpoint === args.where.endpoint) ?? null;
        },
        async findFirst(args: { where: { id: string; userId: string } }) {
          return subscriptions.find((s) => s.id === args.where.id && s.userId === args.where.userId && s.userId === rlsCtx.userId) ?? null;
        },
        async upsert(args: { where: { endpoint: string }; update: Record<string, unknown>; create: Record<string, unknown> }) {
          const existing = subscriptions.find((s) => s.endpoint === args.where.endpoint);
          if (existing) {
            Object.assign(existing, args.update);
            return existing;
          }
          const row = { id: crypto.randomUUID(), lastSuccessAt: null, createdAt: new Date(), ...args.create };
          subscriptions.push(row);
          return row;
        },
        async update(args: { where: { id: string }; data: Record<string, unknown> }) {
          const row = subscriptions.find((s) => s.id === args.where.id)!;
          Object.assign(row, args.data);
          return row;
        },
        async delete(args: { where: { id: string } }) {
          const idx = subscriptions.findIndex((s) => s.id === args.where.id);
          if (idx >= 0) subscriptions.splice(idx, 1);
          return {};
        },
      },
      reminderSchedule: {
        async findMany(args: { where: { userId: string; enabled?: boolean } }) {
          return reminders.filter(
            (r) =>
              r.userId === args.where.userId &&
              r.userId === rlsCtx.userId &&
              r.deletedAt === null &&
              (args.where.enabled === undefined || r.enabled === args.where.enabled)
          );
        },
        async findFirst(args: { where: { id: string; userId: string } }) {
          return reminders.find((r) => r.id === args.where.id && r.userId === args.where.userId && r.userId === rlsCtx.userId && r.deletedAt === null) ?? null;
        },
        async create(args: { data: Record<string, unknown> }) {
          if (args.data.userId !== rlsCtx.userId) throw new Error("RLS violation");
          const row = { id: crypto.randomUUID(), deletedAt: null, createdAt: new Date(), ...args.data };
          reminders.push(row);
          return row;
        },
        async update(args: { where: { id: string }; data: Record<string, unknown> }) {
          const row = reminders.find((r) => r.id === args.where.id)!;
          for (const [k, v] of Object.entries(args.data)) {
            if (v !== undefined) row[k] = v;
          }
          return row;
        },
        async updateMany(args: { where: { userId: string; type: string }; data: Record<string, unknown> }) {
          for (const r of reminders) {
            if (r.userId === args.where.userId && r.type === args.where.type) {
              for (const [k, v] of Object.entries(args.data)) {
                if (v !== undefined) r[k] = v;
              }
            }
          }
          return { count: 1 };
        },
      },
      notificationDelivery: {
        async findMany(args: { where: { userId: string; logDate?: Date } }) {
          return deliveries
            .filter(
              (d) =>
                d.userId === args.where.userId &&
                d.userId === rlsCtx.userId &&
                (args.where.logDate === undefined ||
                  (d.logDate as Date).toISOString().slice(0, 10) === args.where.logDate.toISOString().slice(0, 10))
            )
            .map((d) => ({
              ...d,
              reminder: reminders.find((r) => r.id === d.reminderId) ?? { title: "Reminder", type: "DAILY_LOG_REVIEW" },
            }));
        },
        async create(args: { data: Record<string, unknown> }) {
          const row = { id: crypto.randomUUID(), dispatchedAt: new Date(), ...args.data };
          deliveries.push(row);
          return row;
        },
      },
      dailyReview: {
        async findUnique(args: { where: { userId_logDate: { userId: string; logDate: Date } } }) {
          const { userId, logDate } = args.where.userId_logDate;
          const iso = logDate.toISOString().slice(0, 10);
          return dailyReviews.find((r) => r.userId === userId && (r.logDate as Date).toISOString().slice(0, 10) === iso) ?? null;
        },
        async upsert(args: { where: { userId_logDate: { userId: string; logDate: Date } }; update: Record<string, unknown>; create: Record<string, unknown> }) {
          const existing = await this.findUnique({ where: args.where });
          if (existing) {
            Object.assign(existing, args.update);
            return existing;
          }
          const row = { id: crypto.randomUUID(), ...args.create };
          dailyReviews.push(row);
          return row;
        },
        async deleteMany(args: { where: { userId: string; logDate: Date } }) {
          const iso = args.where.logDate.toISOString().slice(0, 10);
          for (let i = dailyReviews.length - 1; i >= 0; i--) {
            if (dailyReviews[i]!.userId === args.where.userId && (dailyReviews[i]!.logDate as Date).toISOString().slice(0, 10) === iso) {
              dailyReviews.splice(i, 1);
            }
          }
          return { count: 1 };
        },
      },
    };
  }

  return buildClient({}) as unknown as PrismaClient;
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

describe("Notifications, Push Delivery & Cron Scheduler", () => {
  it("isolates preferences/subscriptions/reminders per user and authenticates CRON_SECRET", async () => {
    const db = createMockDb();
    const oidcState = { current: { sub: "a", email: "a@example.com", name: "A" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };
    const app = createApp({ env: testEnv, db, oidc });

    const userA = await signInAs(app, { sub: "a", email: "a@example.com", name: "A" }, oidcState);
    const userB = await signInAs(app, { sub: "b", email: "b@example.com", name: "B" }, oidcState);

    // User A subscribes two devices
    const sub1 = await userA.agent
      .post("/api/notifications/subscriptions")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        endpoint: "https://push.example.com/device-1",
        keys: { p256dh: "k1", auth: "a1" },
        deviceLabel: "Android",
      });
    expect(sub1.status).toBe(201);
    const sub1Id = sub1.body.subscription.id as string;

    // User B cannot delete User A's subscription
    const bDel = await userB.agent
      .delete(`/api/notifications/subscriptions/${sub1Id}`)
      .set("X-CSRF-Token", userB.csrfToken);
    expect(bDel.status).toBe(404);

    // User A creates a custom reminder; User B cannot edit it
    const remRes = await userA.agent
      .post("/api/reminders")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({
        type: "CUSTOM",
        title: "Water",
        message: "Drink water",
        scheduledTime: "15:00",
        frequency: "DAILY",
      });
    expect(remRes.status).toBe(201);
    const remId = remRes.body.reminder.id as string;

    expect(
      (await userB.agent.patch(`/api/reminders/${remId}`).set("X-CSRF-Token", userB.csrfToken).send({ enabled: false })).status
    ).toBe(404);

    // Cron endpoint rejects missing or wrong CRON_SECRET
    expect((await request(app).post("/api/internal/cron/dispatch-reminders")).status).toBe(401);
    expect(
      (await request(app).post("/api/internal/cron/dispatch-reminders").set("Authorization", "Bearer wrong")).status
    ).toBe(401);

    // Valid CRON_SECRET succeeds
    const cronOk = await request(app)
      .post("/api/internal/cron/dispatch-reminders")
      .set("Authorization", `Bearer ${testEnv.CRON_SECRET}`);
    expect(cronOk.status).toBe(200);
    expect(cronOk.body.ok).toBe(true);
  });

  it("delivers to multiple devices, prevents duplicates on repeat runs, and cleans up 410 subscriptions", async () => {
    const db = createMockDb();
    const oidcState = { current: { sub: "a2", email: "a2@example.com", name: "A2" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };
    const app = createApp({ env: testEnv, db, oidc });
    const userA = await signInAs(app, { sub: "a2", email: "a2@example.com", name: "A2" }, oidcState);

    await userA.agent
      .post("/api/notifications/subscriptions")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ endpoint: "https://push.example.com/valid-phone", keys: { p256dh: "p1", auth: "a1" } });

    await userA.agent
      .post("/api/notifications/subscriptions")
      .set("X-CSRF-Token", userA.csrfToken)
      .send({ endpoint: "https://push.example.com/expired-laptop", keys: { p256dh: "p2", auth: "a2" } });

    const sentEndpoints: string[] = [];
    const mockPush: WebPushProvider = {
      isConfigured: () => true,
      getPublicKey: () => "pub",
      async send(sub) {
        if (sub.endpoint.includes("expired")) {
          return { ok: false, permanent: true, statusCode: 410, errorCode: "HTTP_410" };
        }
        sentEndpoints.push(sub.endpoint);
        return { ok: true };
      },
    };

    const scheduler = createReminderScheduler({
      db,
      pushProvider: mockPush,
      triggerName: "ManualDevelopmentTrigger",
    });

    // Dispatch at 20:45 IST (15:15 UTC)
    const now = new Date("2026-11-27T15:15:00.000Z");
    const firstRun = await scheduler.dispatchAll(now);
    expect(firstRun.sentCount).toBe(1);
    expect(firstRun.failedCount).toBe(1);
    expect(firstRun.deactivatedSubscriptions).toBe(1);
    expect(sentEndpoints).toEqual(["https://push.example.com/valid-phone"]);

    // Second run on the same day must NOT send duplicate notifications
    const secondRun = await scheduler.dispatchAll(now);
    expect(secondRun.sentCount).toBe(0);

    // Expired subscription was deactivated
    const subsAfter = await userA.agent.get("/api/notifications/subscriptions");
    expect(subsAfter.body.subscriptions).toHaveLength(1);
  });

  it("allows creating, updating (PUT/PATCH), and toggling reminders when VAPID keys are unset", async () => {
    const db = createMockDb();
    const oidcState = { current: { sub: "no-vapid", email: "nv@example.com", name: "NoVapid" } };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };
    const noVapidEnv: AppEnv = {
      ...testEnv,
      VAPID_PUBLIC_KEY: undefined,
      VAPID_PRIVATE_KEY: undefined,
    };
    const app = createApp({ env: noVapidEnv, db, oidc });
    const user = await signInAs(
      app,
      { sub: "no-vapid", email: "nv@example.com", name: "NoVapid" },
      oidcState
    );

    const keyRes = await user.agent.get("/api/notifications/public-key");
    expect(keyRes.status).toBe(200);
    expect(keyRes.body).toEqual({ configured: false, publicKey: null });

    // Concurrent initial setup calls succeed without race errors
    const [prefRes, remListRes] = await Promise.all([
      user.agent.get("/api/notifications/preferences"),
      user.agent.get("/api/reminders"),
    ]);
    expect(prefRes.status).toBe(200);
    expect(remListRes.status).toBe(200);

    // Create reminder without VAPID keys
    const created = await user.agent
      .post("/api/reminders")
      .set("X-CSRF-Token", user.csrfToken)
      .send({
        type: "CUSTOM",
        title: "Evening Walk",
        message: "Log 20 min walk",
        scheduledTime: "18:30:00",
        frequency: "DAILY",
        weekdays: [],
        enabled: true,
      });
    expect(created.status).toBe(201);
    expect(created.body.reminder.scheduledTime).toBe("18:30");

    const remId = created.body.reminder.id as string;

    // Toggle via PUT
    const toggled = await user.agent
      .put(`/api/reminders/${remId}`)
      .set("X-CSRF-Token", user.csrfToken)
      .send({ enabled: false });
    expect(toggled.status).toBe(200);
    expect(toggled.body.reminder.enabled).toBe(false);

    // Update via PATCH
    const updated = await user.agent
      .patch(`/api/reminders/${remId}`)
      .set("X-CSRF-Token", user.csrfToken)
      .send({ title: "Evening Sunlight", enabled: true });
    expect(updated.status).toBe(200);
    expect(updated.body.reminder.title).toBe("Evening Sunlight");
    expect(updated.body.reminder.enabled).toBe(true);
  });

  it("verifies POST /api/notifications/test payload delivery and per-weekday quiet hours override", async () => {
    const db = createMockDb();
    const weekdaySchedules: Array<Record<string, unknown>> = [];
    (db as unknown as Record<string, unknown>).weekdaySchedule = {
      async findMany(args: { where: { userId: string } }) {
        return weekdaySchedules.filter((w) => w.userId === args.where.userId);
      },
      async upsert(args: {
        where: { userId_dayOfWeek: { userId: string; dayOfWeek: number } };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) {
        const hit = weekdaySchedules.find(
          (w) =>
            w.userId === args.where.userId_dayOfWeek.userId &&
            w.dayOfWeek === args.where.userId_dayOfWeek.dayOfWeek
        );
        if (hit) {
          Object.assign(hit, args.update);
          return hit;
        }
        const row = { id: crypto.randomUUID(), ...args.create };
        weekdaySchedules.push(row);
        return row;
      },
    };
    // Expose weekdaySchedule inside $transaction client too
    const origTx = db.$transaction.bind(db);
    (db as unknown as Record<string, unknown>).$transaction = async <T>(
      fn: (tx: unknown) => Promise<T>
    ): Promise<T> =>
      origTx(async (tx: unknown) => {
        (tx as Record<string, unknown>).weekdaySchedule = (
          db as unknown as Record<string, unknown>
        ).weekdaySchedule;
        return fn(tx);
      });

    const dispatched: Array<{ endpoint: string; title: string; body: string; targetRoute: string }> = [];
    const mockPush: WebPushProvider = {
      isConfigured: () => true,
      getPublicKey: () => "test-vapid-public-key",
      async send(sub, payload) {
        dispatched.push({
          endpoint: sub.endpoint,
          title: payload.title,
          body: payload.body,
          targetRoute: payload.targetRoute,
        });
        return { ok: true };
      },
    };

    const oidcState = {
      current: { sub: "chethan-sub", email: "chethan7505@gmail.com", name: "Chethan" },
    };
    const oidc: OidcProvider = {
      buildAuthUrl: ({ state }) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`,
      exchangeCodeAndVerifyIdToken: async () => oidcState.current,
    };

    const app = createApp({ env: testEnv, db, oidc, pushProvider: mockPush });
    const user = await signInAs(app, oidcState.current, oidcState);

    // Without a browser subscription yet, POST /api/notifications/test returns 400 NO_SUBSCRIPTION
    const noSub = await user.agent
      .post("/api/notifications/test")
      .set("X-CSRF-Token", user.csrfToken);
    expect(noSub.status).toBe(400);

    // Register a device subscription, then send test notification
    const subRes = await user.agent
      .post("/api/notifications/subscriptions")
      .set("X-CSRF-Token", user.csrfToken)
      .send({
        endpoint: "https://fcm.googleapis.com/fcm/send/chethan-device",
        keys: { p256dh: "pub-key-123", auth: "auth-123" },
        deviceLabel: "Android Chrome",
      });
    expect(subRes.status).toBe(201);

    const testPush = await user.agent
      .post("/api/notifications/test")
      .set("X-CSRF-Token", user.csrfToken);
    expect(testPush.status).toBe(200);
    expect(testPush.body).toEqual({ sent: 1, failed: 0 });
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]?.targetRoute).toBe("/app");

    // Configure Friday (dayOfWeek = 4 in Mon=0..Sun=6) quiet hours 20:00–22:00
    const schedPut = await user.agent
      .put("/api/notifications/weekday-schedules")
      .set("X-CSRF-Token", user.csrfToken)
      .send({
        schedules: [
          {
            dayOfWeek: 4,
            wakeTime: "07:00",
            sleepTime: "23:00",
            quietStart: "20:00",
            quietEnd: "22:00",
            isWorkoutDay: true,
          },
        ],
      });
    expect(schedPut.status).toBe(200);

    const scheduler = createReminderScheduler({
      db,
      pushProvider: mockPush,
      triggerName: "VercelCronTrigger",
    });

    // Friday 2026-11-27 20:45 IST (15:15 UTC) is inside Friday quiet hours -> skipped!
    const fridayRun = await scheduler.dispatchAll(new Date("2026-11-27T15:15:00.000Z"));
    expect(fridayRun.sentCount).toBe(0);
    expect(fridayRun.skippedCount).toBe(1);

    // Saturday 2026-11-28 20:45 IST (15:15 UTC) has no quiet hours -> sent!
    const saturdayRun = await scheduler.dispatchAll(new Date("2026-11-28T15:15:00.000Z"));
    expect(saturdayRun.sentCount).toBe(1);
    expect(dispatched).toHaveLength(2);
  });
});
