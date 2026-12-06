#!/usr/bin/env node
/**
 * Runs `prisma migrate deploy` automatically during Vercel production/preview builds
 * when DIRECT_URL (Neon owner connection string) is configured.
 * Safe no-op in local development, tests, or builds without DIRECT_URL.
 */
const { spawnSync } = require("node:child_process");
const path = require("node:path");

function cleanUrl(raw) {
  if (typeof raw !== "string") return "";
  let s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

if (process.env.VERCEL !== "1") {
  process.exit(0);
}

const directUrl = cleanUrl(process.env.DIRECT_URL);
const dbUrl = cleanUrl(process.env.DATABASE_URL);

if (!directUrl) {
  console.warn(
    "[Dinachari] Skipping automatic `prisma migrate deploy`: DIRECT_URL is not set in Vercel Environment Variables."
  );
  process.exit(0);
}

let parsedDirect;
try {
  parsedDirect = new URL(directUrl);
} catch {
  console.warn("[Dinachari] Skipping automatic `prisma migrate deploy`: DIRECT_URL is not a valid URL.");
  process.exit(0);
}

if (parsedDirect.username === "app_user") {
  console.warn(
    "[Dinachari] Skipping automatic `prisma migrate deploy`: DIRECT_URL uses restricted `app_user` role. Set DIRECT_URL to your Neon owner connection string."
  );
  process.exit(0);
}

console.log("[Dinachari] Running `prisma migrate deploy` against Neon via DIRECT_URL...");
const res = spawnSync("npx", ["prisma", "migrate", "deploy"], {
  cwd: path.resolve(__dirname, ".."),
  stdio: "inherit",
  env: {
    ...process.env,
    DIRECT_URL: directUrl,
    ...(dbUrl ? { DATABASE_URL: dbUrl } : {}),
  },
});

if (res.status !== 0) {
  console.error(
    "[Dinachari] Warning: `prisma migrate deploy` exited with status",
    res.status,
    "— continuing build, but check DIRECT_URL and run `npm run db:migrate --workspace=@dinachari/api` if schema errors occur."
  );
} else {
  console.log("[Dinachari] Neon database migrations are up to date.");
}
