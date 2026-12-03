import { createApp } from "./app.js";
import {
  assertNonBypassRlsRole,
  getPrismaClient,
  isUsingMockDb,
  switchToMockDb,
} from "./db.js";
import { getEnv } from "./env.js";

async function assertRoleWithRetry(db: ReturnType<typeof getPrismaClient>, attempts = 3) {
  for (let i = 1; i <= attempts; i++) {
    try {
      return await assertNonBypassRlsRole(db);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // Never retry explicit RLS role security failures
      if (msg.startsWith("Refusing to start:")) throw err;
      if (i === attempts) throw err;
      console.warn(`Database wake-up attempt ${i}/${attempts} failed, retrying in 1.5s...`);
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

async function main() {
  const env = getEnv();
  let db = getPrismaClient();

  if (!isUsingMockDb()) {
    try {
      await assertRoleWithRetry(db, 1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith("Refusing to start:")) throw err;
      console.warn(
        `[AI Studio] Database unreachable (${msg}) — falling back to in-memory mock database.`
      );
      db = switchToMockDb();
    }
  }

  const app = createApp({ env, db });
  const port = Number(
    process.env.API_PORT ||
      (env.NODE_ENV === "production" ? process.env.PORT : undefined) ||
      env.API_PORT ||
      3000
  );

  app.listen(port, "0.0.0.0", () => {
    console.log(`Dinachari server listening on http://0.0.0.0:${port}`);
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
