import express from "express";
import { createApp } from "./src/app.js";
import { assertNonBypassRlsRole, getPrismaClient, isUsingMockDb } from "./src/db.js";
import { getEnv } from "./src/env.js";

const env = getEnv();
const db = getPrismaClient();
const innerApp = createApp({ env, db });

let roleVerified = isUsingMockDb();
let inFlightRoleCheck: Promise<void> | null = null;

async function ensureRlsRoleVerified(): Promise<void> {
  if (roleVerified) return;
  if (!inFlightRoleCheck) {
    inFlightRoleCheck = assertNonBypassRlsRole(db)
      .then(() => {
        roleVerified = true;
      })
      .finally(() => {
        inFlightRoleCheck = null;
      });
  }
  await inFlightRoleCheck;
}

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(async (_req, _res, next) => {
  try {
    await ensureRlsRoleVerified();
    next();
  } catch (err) {
    next(err);
  }
});

app.use(innerApp);

export default app;
