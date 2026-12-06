import { Prisma, PrismaClient } from "@prisma/client";
import { isDatabaseConfigured } from "./env.js";
import { createMockPrismaClient } from "./lib/mockPrisma.js";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  usingMockDb?: boolean;
};

export function isUsingMockDb(): boolean {
  return Boolean(globalForPrisma.usingMockDb);
}

export function switchToMockDb(): PrismaClient {
  globalForPrisma.prisma = createMockPrismaClient();
  globalForPrisma.usingMockDb = true;
  return globalForPrisma.prisma;
}

export function getPrismaClient(): PrismaClient {
  if (!globalForPrisma.prisma) {
    if (!isDatabaseConfigured()) {
      console.warn("[AI Studio] DATABASE_URL not configured — using in-memory mock database.");
      return switchToMockDb();
    }
    try {
      const rawUrl = process.env.DATABASE_URL?.trim() ?? "";
      const cleanedUrl =
        (rawUrl.startsWith('"') && rawUrl.endsWith('"')) ||
        (rawUrl.startsWith("'") && rawUrl.endsWith("'"))
          ? rawUrl.slice(1, -1).trim()
          : rawUrl;
      globalForPrisma.prisma = new PrismaClient({
        ...(cleanedUrl ? { datasources: { db: { url: cleanedUrl } } } : {}),
        log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
      });
      globalForPrisma.usingMockDb = false;
    } catch {
      console.warn("[AI Studio] Failed to initialize PrismaClient — using in-memory mock database.");
      return switchToMockDb();
    }
  }
  return globalForPrisma.prisma;
}

export interface DbRoleInfo {
  rolname: string;
  rolsuper: boolean;
  rolbypassrls: boolean;
}

/**
 * Verifies that the runtime database connection does not use a role with
 * SUPERUSER or BYPASSRLS (such as Neon's default `neon_superuser` owner role),
 * which would silently bypass PostgreSQL Row Level Security policies.
 */
export async function assertNonBypassRlsRole(
  client: PrismaClient = getPrismaClient()
): Promise<DbRoleInfo> {
  const rows = await client.$queryRaw<DbRoleInfo[]>`
    SELECT rolname, rolsuper, rolbypassrls
    FROM pg_roles
    WHERE rolname = current_user
  `;

  const role = rows[0];
  if (!role) {
    throw new Error(
      "Refusing to start: could not determine current database role from pg_roles."
    );
  }

  if (role.rolsuper || role.rolbypassrls) {
    const reasons: string[] = [];
    if (role.rolsuper) reasons.push("SUPERUSER");
    if (role.rolbypassrls) reasons.push("BYPASSRLS");
    throw new Error(
      `Refusing to start: database role "${role.rolname}" has ${reasons.join(" and ")}, which bypasses PostgreSQL Row Level Security. Use the restricted "app_user" role in DATABASE_URL and keep the owner role only in DIRECT_URL for migrations/seeding.`
    );
  }

  return role;
}

const INTERACTIVE_TX_OPTIONS = {
  maxWait: 10_000,
  timeout: 15_000,
};

/**
 * Runs a database callback inside a transaction with `app.current_user_id` set
 * locally (`is_local = true`). Safe for Neon's PgBouncer transaction pooling
 * and enforced by PostgreSQL Row Level Security.
 */
export async function withUserDb<T>(
  userId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  client: PrismaClient = getPrismaClient()
): Promise<T> {
  return client.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
    return fn(tx);
  }, INTERACTIVE_TX_OPTIONS);
}

/**
 * Runs a database callback inside a transaction with `app.current_session_token_hash`
 * set locally (`is_local = true`) for initial session lookup before `userId` is known.
 */
export async function withSessionTokenDb<T>(
  tokenHash: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  client: PrismaClient = getPrismaClient()
): Promise<T> {
  return client.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_session_token_hash', ${tokenHash}, true)`;
    return fn(tx);
  }, INTERACTIVE_TX_OPTIONS);
}

/**
 * Runs a database callback inside a transaction with `app.current_sync_token_hash`
 * set locally (`is_local = true`) for authenticating a live wearable sync Bearer token
 * before `userId` is known.
 */
export async function withSyncTokenDb<T>(
  tokenHash: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
  client: PrismaClient = getPrismaClient()
): Promise<T> {
  return client.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_sync_token_hash', ${tokenHash}, true)`;
    return fn(tx);
  }, INTERACTIVE_TX_OPTIONS);
}

