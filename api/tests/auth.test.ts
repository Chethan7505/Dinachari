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

interface UserRow {
  id: string;
  googleSub: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  createdAt: Date;
}

interface ProfileRow {
  id: string;
  userId: string;
  dateOfBirth: Date | null;
  timezone: string;
  country: string;
  onboardingCompletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface SessionRow {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
}

/**
 * In-memory Prisma mock that enforces the same transaction-local RLS
 * (`app.current_user_id` and `app.current_session_token_hash`) as Postgres.
 */
function createMockDb(): PrismaClient {
  const users: UserRow[] = [];
  const profiles: ProfileRow[] = [];
  const sessions: SessionRow[] = [];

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
        const txCtx = { ...rlsCtx };
        return fn(buildClient(txCtx));
      },
      user: {
        async upsert(args: {
          where: { googleSub: string };
          update: { email: string; name: string; avatarUrl: string | null };
          create: { googleSub: string; email: string; name: string; avatarUrl: string | null };
        }) {
          let existing = users.find((u) => u.googleSub === args.where.googleSub);
          if (existing) {
            existing.email = args.update.email;
            existing.name = args.update.name;
            existing.avatarUrl = args.update.avatarUrl;
            return existing;
          }
          existing = {
            id: crypto.randomUUID(),
            googleSub: args.create.googleSub,
            email: args.create.email,
            name: args.create.name,
            avatarUrl: args.create.avatarUrl,
            createdAt: new Date(),
          };
          users.push(existing);
          return existing;
        },
      },
      userProfile: {
        async upsert(args: {
          where: { userId: string };
          create: { userId: string; timezone: string; country: string };
        }) {
          if (rlsCtx.userId !== args.where.userId) {
            throw new Error("RLS violation on user_profiles");
          }
          let existing = profiles.find((p) => p.userId === args.where.userId);
          if (existing) return existing;
          existing = {
            id: crypto.randomUUID(),
            userId: args.create.userId,
            dateOfBirth: null,
            timezone: args.create.timezone,
            country: args.create.country,
            onboardingCompletedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          profiles.push(existing);
          return existing;
        },
        async findUnique(args: { where: { userId: string } }) {
          const row = profiles.find((p) => p.userId === args.where.userId);
          if (!row || row.userId !== rlsCtx.userId) {
            return null;
          }
          return row;
        },
      },
      session: {
        async create(args: { data: { userId: string; tokenHash: string; expiresAt: Date } }) {
          if (rlsCtx.userId !== args.data.userId) {
            throw new Error("RLS violation on sessions insert");
          }
          const row: SessionRow = {
            id: crypto.randomUUID(),
            userId: args.data.userId,
            tokenHash: args.data.tokenHash,
            expiresAt: args.data.expiresAt,
            createdAt: new Date(),
          };
          sessions.push(row);
          return row;
        },
        async findUnique(args: { where: { tokenHash: string }; include?: { user?: boolean } }) {
          const row = sessions.find((s) => s.tokenHash === args.where.tokenHash);
          if (!row) return null;
          if (row.userId !== rlsCtx.userId && row.tokenHash !== rlsCtx.tokenHash) {
            return null;
          }
          const user = users.find((u) => u.id === row.userId);
          return args.include?.user ? { ...row, user } : row;
        },
        async deleteMany(args: { where: { tokenHash: string; userId: string } }) {
          if (rlsCtx.userId !== args.where.userId) {
            return { count: 0 };
          }
          const idx = sessions.findIndex(
            (s) => s.tokenHash === args.where.tokenHash && s.userId === args.where.userId
          );
          if (idx >= 0) {
            sessions.splice(idx, 1);
            return { count: 1 };
          }
          return { count: 0 };
        },
      },
    };
  }

  return buildClient({}) as unknown as PrismaClient;
}

function createMockOidc(claimsByCode: Record<string, GoogleUserClaims>): OidcProvider {
  return {
    buildAuthUrl({ clientId, redirectUri, state, nonce, codeChallenge }) {
      const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("scope", "openid email profile");
      url.searchParams.set("state", state);
      url.searchParams.set("nonce", nonce);
      url.searchParams.set("code_challenge", codeChallenge);
      url.searchParams.set("code_challenge_method", "S256");
      return url.toString();
    },
    async exchangeCodeAndVerifyIdToken({ code }) {
      const claims = claimsByCode[code];
      if (!claims) {
        throw new Error("Unknown test auth code");
      }
      return claims;
    },
  };
}

async function signInAs(
  app: ReturnType<typeof createApp>,
  code: string
): Promise<{ agent: ReturnType<typeof request.agent>; csrfToken: string }> {
  const agent = request.agent(app);
  const startRes = await agent.get("/api/auth/google");
  expect(startRes.status).toBe(302);
  const location = startRes.headers.location;
  expect(location).toBeTruthy();
  const authUrl = new URL(location!);
  const state = authUrl.searchParams.get("state");
  expect(state).toBeTruthy();

  const cbRes = await agent
    .get("/api/auth/google/callback")
    .query({ code, state });
  expect(cbRes.status).toBe(302);
  expect(cbRes.headers.location).toBe("http://localhost:5173/app");

  const setCookies = cbRes.headers["set-cookie"] as unknown as string[];
  const csrfCookie = setCookies.find((c) => c.startsWith("dinachari_csrf="));
  expect(csrfCookie).toBeTruthy();
  const csrfToken = csrfCookie!.split(";")[0]!.split("=")[1]!;

  return { agent, csrfToken };
}

describe("Auth & user isolation", () => {
  it("rejects OAuth callback with wrong or missing state", async () => {
    const db = createMockDb();
    const oidc = createMockOidc({});
    const app = createApp({ env: testEnv, db, oidc });

    const agent = request.agent(app);
    const startRes = await agent.get("/api/auth/google");
    expect(startRes.status).toBe(302);

    const location = startRes.headers.location;
    expect(location).toBeTruthy();
    const authUrl = new URL(location!);
    expect(authUrl.searchParams.get("scope")).toBe("openid email profile");
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");

    const wrongStateRes = await agent
      .get("/api/auth/google/callback")
      .query({ code: "code-a", state: "tampered-state" });

    expect(wrongStateRes.status).toBe(400);
    expect(wrongStateRes.body.error.code).toBe("INVALID_STATE");

    const noCookieRes = await request(app)
      .get("/api/auth/google/callback")
      .query({ code: "code-a", state: authUrl.searchParams.get("state") });

    expect(noCookieRes.status).toBe(400);
    expect(noCookieRes.body.error.code).toBe("INVALID_STATE");
  });

  it("prevents user A from reading user B's profile through the API and enforces CSRF on logout", async () => {
    const db = createMockDb();
    const oidc = createMockOidc({
      "code-a": {
        sub: "google-sub-a",
        email: "alice@example.com",
        name: "Alice",
      },
      "code-b": {
        sub: "google-sub-b",
        email: "bob@example.com",
        name: "Bob",
      },
    });
    const app = createApp({ env: testEnv, db, oidc });

    const { agent: aliceAgent, csrfToken: aliceCsrf } = await signInAs(app, "code-a");
    const { agent: bobAgent } = await signInAs(app, "code-b");

    const aliceMe = await aliceAgent.get("/api/auth/me");
    expect(aliceMe.status).toBe(200);
    expect(aliceMe.body.user.name).toBe("Alice");
    expect(aliceMe.body.profile.timezone).toBe("Asia/Kolkata");

    const bobMe = await bobAgent.get("/api/auth/me");
    expect(bobMe.status).toBe(200);
    expect(bobMe.body.user.name).toBe("Bob");

    const aliceId = aliceMe.body.user.id as string;
    const bobId = bobMe.body.user.id as string;
    expect(aliceId).not.toBe(bobId);

    // Alice can read only her own profile via /api/profile
    const aliceOwnProfile = await aliceAgent.get("/api/profile");
    expect(aliceOwnProfile.status).toBe(200);
    expect(aliceOwnProfile.body.profile.userId).toBe(aliceId);

    // Bob can read only his own profile via /api/profile
    const bobOwnProfile = await bobAgent.get("/api/profile");
    expect(bobOwnProfile.status).toBe(200);
    expect(bobOwnProfile.body.profile.userId).toBe(bobId);

    // Unauthenticated requests to /api/profile are rejected
    const unauthProfile = await request(app).get("/api/profile");
    expect(unauthProfile.status).toBe(401);

    // Logout requires CSRF token
    const logoutNoCsrf = await aliceAgent.post("/api/auth/logout");
    expect(logoutNoCsrf.status).toBe(403);
    expect(logoutNoCsrf.body.error.code).toBe("CSRF_INVALID");

    // Logout succeeds with CSRF token and invalidates session
    const logoutOk = await aliceAgent
      .post("/api/auth/logout")
      .set("X-CSRF-Token", aliceCsrf);
    expect(logoutOk.status).toBe(200);

    const aliceAfterLogout = await aliceAgent.get("/api/auth/me");
    expect(aliceAfterLogout.status).toBe(401);
  });
});
