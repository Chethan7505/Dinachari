import { describe, expect, it } from "vitest";
import { validateEnv } from "../src/env.js";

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

  it("fails fast with a clear message when required variables are missing or invalid", () => {
    expect(() =>
      validateEnv({
        DATABASE_URL: "not-a-url",
        SESSION_SECRET: "too-short",
      })
    ).toThrowError(/Invalid environment configuration/);
  });
});
