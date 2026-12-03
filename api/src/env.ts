import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env in local development if present; Vercel injects env vars directly.
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().url("DATABASE_URL must be a valid PostgreSQL connection URL"),
  DIRECT_URL: z
    .string()
    .url("DIRECT_URL must be a valid PostgreSQL connection URL")
    .optional(),
  GOOGLE_CLIENT_ID: z.string().min(1, "GOOGLE_CLIENT_ID is required"),
  GOOGLE_CLIENT_SECRET: z.string().min(1, "GOOGLE_CLIENT_SECRET is required"),
  SESSION_SECRET: z
    .string()
    .min(32, "SESSION_SECRET must be at least 32 characters long"),
  APP_URL: z
    .string()
    .url("APP_URL must be a valid URL")
    .transform((url) => url.replace(/\/+$/, "")),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
  CRON_SECRET: z.string().optional(),
  GROQ_API_KEY: z.string().optional(),
  GROQ_TEXT_MODEL: z.string().optional(),
  GROQ_VISION_MODEL: z.string().optional(),
  AI_DAILY_USER_LIMIT: z.coerce.number().int().min(1).max(200).optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(rawEnv: Record<string, string | undefined>): AppEnv {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

const PLACEHOLDER_PATTERN =
  /^(your[-_]|replace[-_]|change[-_]?me|placeholder|example|local-preview-|<.+>$)/i;

function isPlaceholderValue(value: string): boolean {
  return PLACEHOLDER_PATTERN.test(value.trim()) || /your-google-client/i.test(value);
}

export function isDatabaseConfigured(
  rawEnv: Record<string, string | undefined> = process.env
): boolean {
  const url = rawEnv.DATABASE_URL?.trim();
  if (!url || isPlaceholderValue(url)) return false;
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

export function isGoogleOAuthConfigured(
  rawEnv: Record<string, string | undefined> = process.env
): boolean {
  const id = rawEnv.GOOGLE_CLIENT_ID?.trim();
  const secret = rawEnv.GOOGLE_CLIENT_SECRET?.trim();
  return Boolean(id && secret && !isPlaceholderValue(id) && !isPlaceholderValue(secret));
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    const parsed = envSchema.safeParse(process.env);
    if (parsed.success) {
      cachedEnv = parsed.data;
    } else {
      const port =
        process.env.API_PORT ||
        (process.env.NODE_ENV === "production" ? process.env.PORT : undefined) ||
        "3000";
      const fallbackEnv: Record<string, string | undefined> = {
        NODE_ENV: process.env.NODE_ENV || "development",
        API_PORT: port,
        DATABASE_URL:
          process.env.DATABASE_URL ||
          "postgresql://mock:mock@localhost:5432/dinachari_mock",
        DIRECT_URL: process.env.DIRECT_URL || undefined,
        GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || "local-preview-client-id",
        GOOGLE_CLIENT_SECRET:
          process.env.GOOGLE_CLIENT_SECRET || "local-preview-client-secret",
        SESSION_SECRET:
          process.env.SESSION_SECRET ||
          "dinachari-local-preview-session-secret-0123456789",
        APP_URL: process.env.APP_URL || `http://localhost:${port}`,
        VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY || undefined,
        VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || undefined,
        VAPID_SUBJECT: process.env.VAPID_SUBJECT || undefined,
        CRON_SECRET: process.env.CRON_SECRET || undefined,
        GROQ_API_KEY: process.env.GROQ_API_KEY || undefined,
        GROQ_TEXT_MODEL: process.env.GROQ_TEXT_MODEL || undefined,
        GROQ_VISION_MODEL: process.env.GROQ_VISION_MODEL || undefined,
        AI_DAILY_USER_LIMIT: process.env.AI_DAILY_USER_LIMIT || undefined,
      };
      console.warn(
        "[AI Studio] Environment variables not fully configured — using local preview defaults."
      );
      cachedEnv = validateEnv(fallbackEnv);
    }
  }
  return cachedEnv;
}
