# Dinachari

**A calm, private personal routine, Indian/PG nutrition, fitness, pantry, and expense PWA — built to run at ₹0 forever.**

Dinachari is designed for students, hostel/PG residents, and everyday Indian routines. It combines daily habits, hydration, Indian food & PG mess menu logging, rule-based meal guidance, health check-ins, workouts, supplements, pantry stock with FIFO expiry tracking, grocery budgets, wearable imports, and weekly/monthly insights in one fast, offline-ready mobile-first web app.

---

## Highlights & Features

- **Daily Rhythm, Life Modes & Custom Habits (`Home`)**: Daily & weekly habit checklists with **Custom Habit Builder**, diet-aware starter packs, reversible pause/restore, neutral missed-habit context tags (`Busy / Exams`, `Out of stock`, `Not served in PG`), **Flexible Life Modes** (`Sick / Rest`, `Exam / Busy week`, `Travel`, `Home / Festival` with optional reminder pause), customizable **Water bottle presets**, 7-day consistency grid, and a single-transaction `/api/home-summary` backend.
- **PG / Hostel Mess Menu Calendar (`Meals → PG Mess Menu`)**: Set up a 1–4 week rotating mess schedule (or load a diet-aware starter PG menu in one tap), log any meal with a single **"I ate this"** tap, or tweak portions with **"Edit before saving"**.
- **Rule-Based "What Should I Eat Next?" (`Home` & `Meals`)**: Zero-AI, zero-cost meal recommendations grounded in your remaining protein/calorie/fibre gaps, dietary preferences (`Vegetarian`, `Eggetarian`, `Vegan`, `Non-veg`), allergies, PG living setup (fridge / electric kettle), expiring pantry items, unlogged PG menu meals, and remaining monthly ₹ budget.
- **Fast Multi-Add Meal Logging, Barcode Scanner & PG Recipes (`Meals` & `Foods & Recipes`)**:
  - Multi-select multiple dishes in one pass across **Search**, **Favourites**, **Recent**, and **PG Easy (No-cook / Kettle)** tabs, plus one-tap **"Copy a recent meal"**.
  - **Packaged Food Barcode Scanner** using your browser's native `BarcodeDetector` (with manual fallback) + free **Open Food Facts (ODbL)** lookup and confirmation review.
  - **PG-Room & Kettle Recipe Builder**: Combine ingredients into reusable dishes with approximate per-serving nutrition that automatically sync to your Food Library.
  - Separate non-judgemental Satisfaction, Fullness, and Appetite ratings; optional habit-credit confirmation; optional Groq-powered text/voice/photo AI estimation (always confirmation-gated, zero photo retention).
- **Health, Supplements, Workouts & Live Watch Auto-Sync**: Track body weight (with weekly moving average & **gentle rolling-average checkpoints**), measurements, overnight sleep, outdoor time, daily check-ins, **multi-dose supplement schedules with bottle refill countdown & 1-tap "Add to grocery"**, workouts with **Personal Records, last-session hints & built-in rest timer**, manual JSON/CSV wearable imports, and **Live Watch Auto-Sync** (`POST /api/wearables/live-sync` with revocable hashed Bearer sync tokens for automated Android Health Connect / NoiseFit background syncing).
- **Pantry, Auto-Grocery Planner & Budget Value (`Pantry & Budget`)**: FIFO expiry-lot tracking, low-stock alerts, one-tap **Auto-fill from stock & recipes** grocery planner, monthly food expenses in ₹, recurring item **Price History**, and approximate **Cost per 10g Protein (`₹ / 10g P`)** rankings.
- **Insights, Weekly Reflection, Offline Queue & Privacy**: Weekly/monthly Recharts analytics (lazy-loaded), **Gentle Weekly Review & Reflection** cards surfacing steady habits and recurring context patterns, CSV/JSON exports, IndexedDB offline outbox with conflict/failure review, full account data export, and cascade-safe account deletion.
- **Multi-User Security by Default**: Every user-owned PostgreSQL table enforces `ENABLE` & `FORCE ROW LEVEL SECURITY` using a restricted `app_user` role (verified by a startup role guard that refuses `SUPERUSER`/`BYPASSRLS`), HttpOnly signed sessions, hashed sync tokens, and CSRF protection.

---

## Tech Stack (₹0 Forever)

| Layer | Technology |
| --- | --- |
| Frontend PWA | React 19, Vite 6, TypeScript, Tailwind CSS v4, Service Worker + IndexedDB offline queue |
| Backend API | Express 4, TypeScript, Zod validation |
| Database & Auth | PostgreSQL (Neon Free), Prisma 6 (PostgreSQL RLS via `app_user`), Google OAuth 2.0 (OIDC) |
| Hosting | Vercel Hobby (static SPA + serverless Express handler) |
| Optional Free Extras | Groq free tier (confirmation-gated AI estimates), native Web Push (VAPID, no third-party service) |

---

## Prerequisites

- Node.js 20+ and npm 10+
- A free [Neon](https://neon.tech) PostgreSQL project (optional for local in-memory preview)
- A free [Google Cloud](https://console.cloud.google.com) OAuth 2.0 Web Client (optional for local preview)
- A free [Vercel Hobby](https://vercel.com) account (for production deployment)

---

## Local Setup

1. **Install dependencies** from the repository root:

   ```bash
   npm install
   ```

2. **Configure environment variables** (for real Neon PostgreSQL + Google OAuth):

   ```bash
   cp .env.example .env
   ```

   Generate a random `SESSION_SECRET` (at least 32 characters):

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. **Run database migrations and seed** (using `DIRECT_URL`, which connects as the Neon owner role):

   ```bash
   npm run db:migrate --workspace=api
   npm run db:seed --workspace=api
   ```

4. **Set the `app_user` password in Neon SQL Editor** (migrations create `app_user` without a password):

   ```sql
   ALTER ROLE app_user WITH PASSWORD 'your-strong-random-password';
   ```

   Point `DATABASE_URL` in `.env` to `app_user` on the **pooled** (`-pooler`) Neon host:

   ```text
   DATABASE_URL="postgresql://app_user:YOUR_PASSWORD@ep-your-project-pooler.region.aws.neon.tech/neondb?sslmode=require"
   ```

   Keep `DIRECT_URL` as the Neon owner role (used only for `prisma migrate` and `db:seed`). On startup, the API checks `pg_roles` and refuses to boot if `DATABASE_URL` has `SUPERUSER` or `BYPASSRLS`.

5. **Start the development server**:

   ```bash
   npm run dev
   ```

   - In full-stack dev (`npm run dev`), the unified dev server serves the PWA and `/api/*` on `http://localhost:3000` (with an automatic in-memory fallback when `DATABASE_URL` is not configured locally, so you can explore the full UI immediately without credentials).
   - For separate Vite + Express local dev against a real `.env`, ensure `APP_URL` matches your browser origin (`http://localhost:3000` or `http://localhost:5173`).

---

## Debugging `redirect_uri_mismatch` (Google OAuth)

If Google shows `Error 400: redirect_uri_mismatch` during local sign-in:

1. Check the `redirect_uri=` query param in Google's error URL (or inspect the `Location` header from `GET /api/auth/google`).
2. Confirm `APP_URL` in `.env` matches your browser's exact origin (no trailing slash, `localhost` not `127.0.0.1`).
3. In **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client IDs**, add the exact **Authorized redirect URIs**:
   - Local: `http://localhost:3000/api/auth/google/callback` (or `http://localhost:5173/api/auth/google/callback` if using Vite standalone)
   - Production: `https://<your-app>.vercel.app/api/auth/google/callback`
4. Restart `npm run dev` after updating `.env`.

---

## Testing, Typechecking & Building

Run all unit and mock-based API/Web integration tests (no live database required):

```bash
npm run typecheck
npm test
npm run build
```

Run the live PostgreSQL RLS isolation test (`api/tests/rls.live.test.ts`) against a free Neon branch configured with `app_user`:

```bash
TEST_DATABASE_URL="postgresql://app_user:PASSWORD@ep-branch-pooler.region.aws.neon.tech/neondb?sslmode=require" npm test
```

---

## Deploying to Vercel Hobby

1. Push the repository to GitHub.
2. Import the repository into Vercel (Hobby plan).
3. Set environment variables in **Vercel Project Settings → Environment Variables**:
   - `DATABASE_URL` (Neon pooled `-pooler` URL using `app_user`)
   - `DIRECT_URL` (Neon direct/unpooled owner URL)
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - `SESSION_SECRET`
   - `APP_URL` (`https://<your-app>.vercel.app`, no trailing slash)
   - Optional: `GROQ_API_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`
4. Add `https://<your-app>.vercel.app/api/auth/google/callback` to Authorized Redirect URIs in Google Cloud Console.
5. Run `npx prisma migrate deploy --schema=api/prisma/schema.prisma` against your production database before first sign-in.

---

## Web Push Notifications & Daily Reminder Setup

1. Generate free local VAPID keys:

   ```bash
   npx web-push generate-vapid-keys
   ```

2. Add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (e.g. `mailto:you@example.com`), and `CRON_SECRET` (16+ random chars) to `.env` and Vercel Environment Variables.
3. In **Settings → Notifications & Daily Reminders**, tap **Enable notifications** and use **Send test notification** to verify delivery.
4. `vercel.json` schedules `15 15 * * *` (15:15 UTC = 20:45 `Asia/Kolkata`, within Vercel Hobby's 1/day cron limit).

---

## Project Docs

- **Product Spec & Guardrails:** [MASTER_SPEC.md](MASTER_SPEC.md)
- **Architecture & Batch Decisions:** [docs/DECISIONS.md](docs/DECISIONS.md)
- **Review & Feature Roadmap:** [docs/REVIEW_AND_PROPOSALS.md](docs/REVIEW_AND_PROPOSALS.md)
- **Vercel + Neon Deployment Guide:** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- **Android Health Connect / NoiseFit PoC:** [docs/HEALTH_CONNECT_POC.md](docs/HEALTH_CONNECT_POC.md)
