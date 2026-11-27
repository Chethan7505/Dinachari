import { createApp } from "./app.js";
import { assertNonBypassRlsRole, getPrismaClient } from "./db.js";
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
  const db = getPrismaClient();
  await assertRoleWithRetry(db);

  const app = createApp({ env, db });

  app.listen(env.API_PORT, () => {
    console.log(`Dinachari API listening on http://localhost:${env.API_PORT}`);
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
