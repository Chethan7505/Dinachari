import { createApp } from "./app.js";
import { assertNonBypassRlsRole, getPrismaClient } from "./db.js";
import { getEnv } from "./env.js";

async function main() {
  const env = getEnv();
  const db = getPrismaClient();
  await assertNonBypassRlsRole(db);

  const app = createApp({ env, db });

  app.listen(env.API_PORT, () => {
    console.log(`Dinachari API listening on http://localhost:${env.API_PORT}`);
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
