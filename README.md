# Dinachari

Personal routine, nutrition, and daily tracking PWA.

## Prerequisites

- Node.js 20+ and npm 10+
- A free [Neon](https://neon.tech) PostgreSQL project
- A free [Google Cloud](https://console.cloud.google.com) OAuth 2.0 Web Client
- A free [Vercel Hobby](https://vercel.com) account (for deployment)

## Local Setup

1. Install dependencies from the repository root:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` in the repository root and fill in your values:

   ```bash
   cp .env.example .env
   ```

   Generate a random `SESSION_SECRET` (at least 32 characters):

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. Run database migrations and seed (using `DIRECT_URL`, which connects as the Neon owner role):

   ```bash
   npm run db:migrate --workspace=api
   npm run db:seed --workspace=api
   ```

4. Set the `app_user` password in the **Neon SQL Editor** (migrations create `app_user` without a password):

   ```sql
   ALTER ROLE app_user WITH PASSWORD 'your-strong-random-password';
   ```

   Then update `DATABASE_URL` in `.env` to use `app_user` on the **pooled** (`-pooler`) Neon host:

   ```text
   DATABASE_URL="postgresql://app_user:YOUR_PASSWORD@ep-your-project-pooler.region.aws.neon.tech/neondb?sslmode=require"
   ```

   Keep `DIRECT_URL` as the Neon owner role (used only for `prisma migrate` and `db:seed`). On startup, the API checks `pg_roles` and refuses to boot if `DATABASE_URL` has `SUPERUSER` or `BYPASSRLS`.

5. Start both the API (`http://localhost:3001`) and Web PWA (`http://localhost:5173`):

   ```bash
   npm run dev
   ```

   In development, the Vite server on port `5173` proxies `/api/*` requests to `http://localhost:3001` (`web/vite.config.ts`), so Google OAuth cookies and callbacks stay on `http://localhost:5173`.

## Debugging `redirect_uri_mismatch` (Google OAuth)

If Google shows `Error 400: redirect_uri_mismatch` during local sign-in:

1. Check the `redirect_uri=` parameter in the URL on Google's error page (or inspect the `Location` header returned by `GET /api/auth/google`).
2. Confirm `APP_URL` in `.env` is `http://localhost:5173` (no trailing slash, `localhost` not `127.0.0.1`, port `5173` not `3001`), matching the browser's address bar.
3. In **Google Cloud Console -> APIs & Services -> Credentials -> OAuth 2.0 Client IDs**, verify **Authorized redirect URIs** contains the exact string:
   - Local: `http://localhost:5173/api/auth/google/callback`
   - Production: `https://<your-app>.vercel.app/api/auth/google/callback`
4. Restart `npm run dev` after changing `.env` so the API reloads `APP_URL`.

## Running Tests & Typecheck

Run all unit and mock-based integration tests without a database:

```bash
npm test
```

To also run the live PostgreSQL RLS isolation test (`api/tests/rls.live.test.ts`), create a free Neon branch, run migrations and set the `app_user` password on that branch, then set `TEST_DATABASE_URL` to the branch's pooled `app_user` URL:

## Deployment & Docs

- **Deployment (Vercel Hobby + Neon Free, ₹0):** See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
- **Android Health Connect / NoiseFit PoC:** See [docs/HEALTH_CONNECT_POC.md](docs/HEALTH_CONNECT_POC.md).
- **Architecture & Decisions:** See [docs/DECISIONS.md](docs/DECISIONS.md).

```bash
TEST_DATABASE_URL="postgresql://app_user:PASSWORD@ep-branch-pooler.region.aws.neon.tech/neondb?sslmode=require" npm test
```

Run TypeScript checks across both workspaces:

```bash
npm run typecheck
```

## Deploying to Vercel Hobby

1. Push the repository to GitHub.
2. Import the repository into Vercel (Hobby plan).
3. Add the following environment variables in Vercel Project Settings -> Environment Variables:
   - `DATABASE_URL` (Neon pooled URL with `-pooler`)
   - `DIRECT_URL` (Neon direct/unpooled URL)
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `SESSION_SECRET`
   - `APP_URL` (your production `https://...vercel.app` URL, no trailing slash)
4. Add `https://<your-app>.vercel.app/api/auth/google/callback` to Authorized Redirect URIs in Google Cloud Console.
5. Deploy. Run `npx prisma migrate deploy --schema=api/prisma/schema.prisma` against your production database before first login.

## Responsive & Pop-up Verification Checklist

Before releasing UI changes, manually verify every modal/sheet (including **Log a meal**, **Add food**, **Habit alternatives**, and **More** nav sheet) in both light and dark themes at:

- `360 x 640` (small Android phone portrait) — sticky header & footer visible, no horizontal overflow, 1–5 rating labels legible
- `390 x 844` (standard phone portrait) — bottom sheet <= 92% viewport height, body scrolls smoothly
- `768` wide (tablet) — centred dialog, `<= 640px` wide
- `1280` wide (desktop) — centred dialog, `<= 90%` viewport height, sidebar navigation visible
- Phone landscape (~`640 x 360`) — sticky footer buttons reachable without clipping
- `200%` browser zoom — focus trap, Escape close, and scroll work without off-screen controls

## Supplements & Workouts Local Testing

1. Run `npm run db:seed --workspace=api` (with `DIRECT_URL` set) to seed the default exercise library (`Push-ups`, `Squats`, `Lunges`, `Plank`, `Dumbbell rows`, `Dumbbell curls`, `Walking`, `Running`, `Cycling`).
2. Log in and open **Supplements** (via the **More** sheet on mobile or sidebar on desktop) to create supplements with multi-ingredient compositions, schedules, and intake logs.
3. Open **Workouts** to log quick or detailed strength/cardio/walking sessions, create routine templates, and verify that completed strength sessions automatically update the weekly **Strength training** habit on **Home** without double-counting.

## Web Push Notifications & Daily Reminder Setup

1. Generate VAPID keys locally (free, no third-party account needed):

   ```bash
   npx web-push generate-vapid-keys
   ```

2. Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (e.g. `mailto:you@example.com`), and `CRON_SECRET` (16+ random characters) in `.env` (locally) and Vercel Environment Variables (production).
3. In the app, go to **Settings → Notifications & Daily Reminders** and tap **Enable notifications** (permission is only requested on explicit user action).
4. **Testing locally without waiting until 20:45 IST:**
   - Use the **Send test notification** button in **Settings → Notifications & Daily Reminders**, or
   - Trigger the protected scheduler manually with `CRON_SECRET`:
     ```bash
     curl -X POST http://localhost:3001/api/internal/cron/dispatch-reminders -H "Authorization: Bearer YOUR_CRON_SECRET"
     ```
5. **Vercel Hobby Cron limitation:** `vercel.json` schedules `15 15 * * *` (15:15 UTC = 20:45 `Asia/Kolkata`). Vercel Hobby allows at most one cron run per day with up to ~1 hour of execution jitter. Browser push notifications require an installed PWA or supported browser with notifications allowed in OS settings.
