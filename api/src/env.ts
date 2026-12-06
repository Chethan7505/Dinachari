import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

const currentDir = typeof __dirname !== "undefined" ? __dirname : process.cwd();
// Load root .env in local development if present; Vercel injects env vars directly.
dotenv.config({ path: path.resolve(currentDir, "../../.env") });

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

function cleanEnvValue(value: string | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  let trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeAppUrl(
  rawAppUrl: string | undefined,
  rawVercelUrl: string | undefined
): string | undefined {
  const cleaned = cleanEnvValue(rawAppUrl);
  if (cleaned) {
    if (!/^https?:\/\//i.test(cleaned) && /^[a-z0-9.-]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(cleaned)) {
      return `https://${cleaned}`;
    }
    return cleaned;
  }
  const vercelUrl = cleanEnvValue(rawVercelUrl);
  if (vercelUrl) {
    return /^https?:\/\//i.test(vercelUrl) ? vercelUrl : `https://${vercelUrl}`;
  }
  return undefined;
}

function sanitizeRawEnv(
  rawEnv: Record<string, string | undefined>
): Record<string, string | undefined> {
  return {
    NODE_ENV: cleanEnvValue(rawEnv.NODE_ENV),
    API_PORT: cleanEnvValue(rawEnv.API_PORT),
    DATABASE_URL: cleanEnvValue(rawEnv.DATABASE_URL),
    DIRECT_URL: cleanEnvValue(rawEnv.DIRECT_URL),
    GOOGLE_CLIENT_ID: cleanEnvValue(rawEnv.GOOGLE_CLIENT_ID),
    GOOGLE_CLIENT_SECRET: cleanEnvValue(rawEnv.GOOGLE_CLIENT_SECRET),
    SESSION_SECRET: cleanEnvValue(rawEnv.SESSION_SECRET),
    APP_URL: normalizeAppUrl(rawEnv.APP_URL, rawEnv.VERCEL_URL),
    VAPID_PUBLIC_KEY: cleanEnvValue(rawEnv.VAPID_PUBLIC_KEY),
    VAPID_PRIVATE_KEY: cleanEnvValue(rawEnv.VAPID_PRIVATE_KEY),
    VAPID_SUBJECT: cleanEnvValue(rawEnv.VAPID_SUBJECT),
    CRON_SECRET: cleanEnvValue(rawEnv.CRON_SECRET),
    GROQ_API_KEY: cleanEnvValue(rawEnv.GROQ_API_KEY),
    GROQ_TEXT_MODEL: cleanEnvValue(rawEnv.GROQ_TEXT_MODEL),
    GROQ_VISION_MODEL: cleanEnvValue(rawEnv.GROQ_VISION_MODEL),
    AI_DAILY_USER_LIMIT: cleanEnvValue(rawEnv.AI_DAILY_USER_LIMIT),
  };
}

export function validateEnv(rawEnv: Record<string, string | undefined>): AppEnv {
  const parsed = envSchema.safeParse(sanitizeRawEnv(rawEnv));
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
  const url = cleanEnvValue(rawEnv.DATABASE_URL);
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
  const id = cleanEnvValue(rawEnv.GOOGLE_CLIENT_ID);
  const secret = cleanEnvValue(rawEnv.GOOGLE_CLIENT_SECRET);
  return Boolean(id && secret && !isPlaceholderValue(id) && !isPlaceholderValue(secret));
}

function isValidUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

let cachedEnv: AppEnv | null = null;
let cachedEnvWarnings: string[] = [];

export function resetEnvCache(): void {
  cachedEnv = null;
  cachedEnvWarnings = [];
}

export function getEnvWarnings(): string[] {
  return [...cachedEnvWarnings];
}

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    const sanitized = sanitizeRawEnv(process.env);
    const parsed = envSchema.safeParse(sanitized);
    if (parsed.success) {
      cachedEnv = parsed.data;
      cachedEnvWarnings = [];
    } else {
      cachedEnvWarnings = parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "env"}: ${issue.message}`
      );
      const rawPort =
        sanitized.API_PORT ||
        (sanitized.NODE_ENV === "production" ? cleanEnvValue(process.env.PORT) : undefined) ||
        "3000";
      const parsedPort = Number(rawPort);
      const safePort =
        Number.isInteger(parsedPort) && parsedPort >= 1 && parsedPort <= 65535
          ? String(parsedPort)
          : "3000";

      const safeNodeEnv =
        sanitized.NODE_ENV === "production" ||
        sanitized.NODE_ENV === "development" ||
        sanitized.NODE_ENV === "test"
          ? sanitized.NODE_ENV
          : "development";

      const safeSessionSecret =
        sanitized.SESSION_SECRET && sanitized.SESSION_SECRET.length >= 32
          ? sanitized.SESSION_SECRET
          : "dinachari-local-preview-session-secret-0123456789";

      const parsedAiLimit = sanitized.AI_DAILY_USER_LIMIT
        ? Number(sanitized.AI_DAILY_USER_LIMIT)
        : NaN;
      const safeAiLimit =
        Number.isInteger(parsedAiLimit) && parsedAiLimit >= 1 && parsedAiLimit <= 200
          ? String(parsedAiLimit)
          : undefined;

      const fallbackEnv: Record<string, string | undefined> = {
        NODE_ENV: safeNodeEnv,
        API_PORT: safePort,
        DATABASE_URL: isValidUrl(sanitized.DATABASE_URL)
          ? sanitized.DATABASE_URL
          : "postgresql://mock:mock@localhost:5432/dinachari_mock",
        DIRECT_URL: isValidUrl(sanitized.DIRECT_URL) ? sanitized.DIRECT_URL : undefined,
        GOOGLE_CLIENT_ID: sanitized.GOOGLE_CLIENT_ID || "local-preview-client-id",
        GOOGLE_CLIENT_SECRET: sanitized.GOOGLE_CLIENT_SECRET || "local-preview-client-secret",
        SESSION_SECRET: safeSessionSecret,
        APP_URL: isValidUrl(sanitized.APP_URL)
          ? sanitized.APP_URL
          : `http://localhost:${safePort}`,
        VAPID_PUBLIC_KEY: sanitized.VAPID_PUBLIC_KEY,
        VAPID_PRIVATE_KEY: sanitized.VAPID_PRIVATE_KEY,
        VAPID_SUBJECT: sanitized.VAPID_SUBJECT,
        CRON_SECRET: sanitized.CRON_SECRET,
        GROQ_API_KEY: sanitized.GROQ_API_KEY,
        GROQ_TEXT_MODEL: sanitized.GROQ_TEXT_MODEL,
        GROQ_VISION_MODEL: sanitized.GROQ_VISION_MODEL,
        AI_DAILY_USER_LIMIT: safeAiLimit,
      };
      console.warn(
        `[Dinachari] Environment variables incomplete or malformed (${cachedEnvWarnings.join("; ")}) — using safe defaults for missing/invalid fields.`
      );
      cachedEnv = validateEnv(fallbackEnv);
    }
  }
  return cachedEnv;
}
