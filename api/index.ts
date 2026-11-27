import type { Request, Response } from "express";
import { createApp } from "./src/app.js";
import { assertNonBypassRlsRole, getPrismaClient } from "./src/db.js";
import { getEnv } from "./src/env.js";

const env = getEnv();
const db = getPrismaClient();
const roleCheckPromise = assertNonBypassRlsRole(db);
const app = createApp({ env, db });

export default async function handler(req: Request, res: Response) {
  await roleCheckPromise;
  return app(req, res);
}
