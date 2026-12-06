import { afterEach, describe, expect, it } from "vitest";
import { getEnv, getEnvWarnings, resetEnvCache, validateEnv } from "../src/env.js";

const validEnv = {
  NODE_ENV: "test",
  API_PORT: "3001",
  DATABASE_URL: "postgresql://user:pass@ep-test-pooler.aws.neon.tech/neondb?sslmode=require",
  DIRECT_URL: "postgresql://user:pass@ep-test.aws.neon.tech/neondb?sslmode=require",
  GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
  SESSION_SECRET: "a-very-long-random-session-secret-32-chars",
  APP_URL: "http://localhost:5173/",
};

describe("validateEnv", () => {
  it("parses valid environment variables and strips trailing slash from APP_URL", () => {
    const parsed = validateEnv(validEnv);
    expect(parsed.APP_URL).toBe("http://localhost:5173");
    expect(parsed.API_PORT).toBe(3001);
    expect(parsed.NODE_ENV).toBe("test");
  });

  it("strips accidental quotes, whitespace, empty optionals, and normalizes bare APP_URL", () => {
    const parsed = validateEnv({
      ...validEnv,
      DATABASE_URL: `  "${validEnv.DATABASE_URL}"  `,
      DIRECT_URL: "   ",
      APP_URL: "dinachari-ccm.vercel.app/",
      AI_DAILY_USER_LIMIT: "",
    });
    expect(parsed.DATABASE_URL).toBe(validEnv.DATABASE_URL);
    expect(parsed.DIRECT_URL).toBeUndefined();
    expect(parsed.APP_URL).toBe("https://dinachari-ccm.vercel.app");
    expect(parsed.AI_DAILY_USER_LIMIT).toBeUndefined();
  });

  it("fails fast with a clear message when required variables are missing or invalid", () => {
    expect(() =>
      validateEnv({
        DATABASE_URL: "not-a-url",
        SESSION_SECRET: "too-short",
      })
    ).toThrowError(/Invalid environment configuration/);
  });
});

describe("getEnv resilience", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCache();
  });

  it("never throws synchronously even when Vercel env vars are partially malformed", () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: "production",
      DATABASE_URL: "not-a-valid-url",
      DIRECT_URL: "also-not-a-url",
      SESSION_SECRET: "short",
      APP_URL: "not valid url with spaces",
      AI_DAILY_USER_LIMIT: "0",
    };
    resetEnvCache();

    const env = getEnv();
    expect(env.NODE_ENV).toBe("production");
    expect(env.SESSION_SECRET.length).toBeGreaterThanOrEqual(32);
    expect(env.APP_URL).toMatch(/^http/);
    expect(getEnvWarnings().length).toBeGreaterThan(0);
  });
});
