# Dinachari

**A calm, private personal routine, Indian/PG nutrition, fitness, pantry, and expense PWA.**

Dinachari is designed for students, hostel/PG residents, and everyday Indian routines. It brings together daily habits, hydration, Indian food & PG mess menu logging, rule-based meal guidance, guided home/gym workouts with audio coaching, health check-ins, smartwatch sync, supplements, pantry stock with FIFO expiry tracking, optional food budgets, and weekly/monthly insights in one fast, offline-ready web app.

---

## Highlights & Features

- **Full Multi-Language Interface (`English`, `ಕನ್ನಡ`, `हिन्दी`) & Guest Exploration**:
  - Switch seamlessly between English, Kannada, and Hindi across the entire application — navigation, landing screen, onboarding calculator, every workspace page, and the live workout audio coach.
  - Explore the nutrition target calculator, Indian & PG food library (with Kannada & Hindi search + native browser voice search), and guided workout previews via **Explore as Guest**, then sign in with Google when ready to log and save private data.
- **Daily Rhythm, Life Modes & Custom Habits (`Home`)**:
  - Daily & weekly habit checklists with **Custom Habit Builder**, diet-aware starter packs, reversible pause/restore, neutral missed-habit context tags (`Busy / Exams`, `Out of stock`, `Not served in PG`), **Flexible Life Modes** (`Sick / Rest`, `Exam / Busy week`, `Travel`, `Home / Festival` with optional reminder pause), customizable **Water bottle presets**, 7-day consistency grid, and a single-transaction `/api/home-summary` backend.
- **Activity-Aware Nutrition Targets, PG Mess Menu & Weekly Meal Planner (`Meals`)**:
  - Evidence-based protein estimates (`0.83–1.8 g/kg/day`, ICMR-NIN 2024 + ACSM/ISSN) with BMI `>= 30` adjustment and quick g/kg presets.
  - Rotating 1–4 week **PG / Hostel Mess Menu** with one-tap **"I ate this"** logging, optional **7-day Weekly Meal Planner** with one-tap **"Copy last week"** and **Auto Grocery List** generation (subtracting pantry stock with automatic metric conversion and ₹ cost estimates), and rule-based **"What Should I Eat Next?"** guidance.
- **Personalized Guided Workout Planner, Trainer Library, Strength Milestones & Live Audio Coach (`Workouts`)**:
  - Choose your setup (**Home — No equipment**, **Home — Dumbbells/Bands**, or **Full Gym**), training focus, duration, and days/week to generate a flexible weekly muscle-group split showing exact **time required** per session.
  - **Fully editable plan**: remove, swap, reorder, or add exercises and adjust sets/reps/rest with live completion time recalculation.
  - **Filterable Trainer Library** across **Strength, HIIT, Yoga, and Mobility** (filterable by style, duration, and equipment).
  - **Live Guided Workout Player**: animated biomechanical form SVGs, circular countdown timers, benefits, form rules/safety checkpoints, Inhale/Exhale breathing cadence, **Web Speech + Web Audio live voice coach** (EN/KN/HI), **Gentle Strength Milestones**, and **automatic workout logging** on completion (alongside manual logging, Personal Records, progression charts, and a built-in rest timer).
- **Fast Multi-Add Meal Logging, Voice Search, Barcode Scanner & PG Recipes (`Meals` & `Foods & Recipes`)**:
  - Multi-select multiple dishes in one pass across **Search**, **Favourites**, **Recent**, and **PG Easy (No-cook / Kettle)** tabs, plus one-tap **"Copy a recent meal"**.
  - **Native Browser Voice Search** inside the Food Library using Web Speech API matched to your selected language (`en-IN`, `kn-IN`, `hi-IN`).
  - **Packaged Food Barcode Scanner** using your browser's native `BarcodeDetector` (with manual fallback) + **Open Food Facts (ODbL)** lookup and confirmation review.
  - **PG-Room & Kettle Recipe Builder**: Combine ingredients into reusable dishes with approximate per-serving nutrition that automatically sync to your Food Library.
  - Separate non-judgemental Satisfaction, Fullness, and Appetite ratings; optional habit-credit confirmation; optional Groq-powered text/voice/photo AI estimation (always confirmation-gated, zero photo retention).
- **Health, Weight Milestones, Supplements & Smartwatch Sync (`Health` & `Supplements`)**:
  - Track body weight (with weekly moving average & **gentle 1–2 kg rolling-average weight milestones**), optional body measurement trend charts, overnight sleep, outdoor time, daily check-ins, and **multi-dose supplement schedules with bottle refill countdown & 1-tap "Add to grocery"**.
  - **Smartwatch & Activity Integration**: step-by-step `?` help guides for exporting/importing Google Fit Takeout CSV (including automatic workout extraction & deduplication), Android Health Connect, and NoiseFit JSON/CSV files, plus **Live Watch Auto-Sync** (`POST /api/wearables/live-sync` with revocable hashed Bearer sync tokens).
- **Pantry, Auto-Grocery Planner & Optional Budget (`Pantry & Budget`)**:
  - Structured pantry & grocery units (`g`, `kg`, `ml`, `L`, `pcs`, `pack`, `scoops`, `bottle`, `dozen`) with automatic compatible metric conversion (`g ↔ kg`, `ml ↔ L`), FIFO expiry-lot tracking, low-stock alerts, and one-tap **Auto-fill from stock & recipes** grocery planner.
  - Optional **Limited monthly food budget** tracking in ₹ (hidden unless explicitly enabled), recurring item **Price History**, and approximate **Cost per 10g Protein (`₹ / 10g P`)** rankings.
- **Insights, Pattern Explorer, Backups, Schedules & Data Privacy (`Insights` & `Settings`)**:
  - Weekly/monthly Recharts analytics (lazy-loaded), **Descriptive Routine Pattern Explorer** (breakfast vs protein, workout vs hydration/energy, outside food spend share), **Gentle Weekly Review & Reflection**, clean **Print / Save PDF** summary view, and CSV/JSON exports.
  - **JSON Backup Preview & Safe Restore** (idempotent merge without overwriting existing entries), **Granular Data Cleanup** (clear wearable imports, notification logs, or AI logs without deleting your account), full account export, and cascade-safe account deletion.
  - **Per-Weekday Routine & Quiet-Hours Schedules** (Mon–Sun wake/sleep/quiet-hours overrides with Weekday/Weekend quick preset), **Web Push Notification Action Buttons** (`+250 ml water` quick-log action and `Open checklist`), and an IndexedDB offline outbox with conflict/failure review.
- **Multi-User Security by Default**:
  - Every user-owned PostgreSQL table enforces `ENABLE` & `FORCE ROW LEVEL SECURITY` using a restricted `app_user` role (verified by a startup role guard that refuses `SUPERUSER`/`BYPASSRLS`), HttpOnly signed sessions, hashed sync tokens, and CSRF protection.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend PWA | React 19, Vite 6, TypeScript, Tailwind CSS v4, Service Worker + IndexedDB offline queue |
| Backend API | Express 4, TypeScript, Zod validation |
| Database & Auth | PostgreSQL (Neon), Prisma 6 (PostgreSQL RLS via `app_user`), Google OAuth 2.0 (OIDC) |
| Hosting | Vercel Hobby (static SPA + serverless Express handler) |
| Optional Extras | Groq API (confirmation-gated AI estimates), native Web Push (VAPID) |

---

## Prerequisites

- Node.js 20+ and npm 10+
- A [Neon](https://neon.tech) PostgreSQL project (optional for local in-memory preview)
- A [Google Cloud](https://console.cloud.google.com) OAuth 2.0 Web Client (optional for local preview)
- A [Vercel](https://vercel.com) account (for production deployment)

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

Run the live PostgreSQL RLS isolation test (`api/tests/rls.live.test.ts`) against a Neon branch configured with `app_user`:

```bash
TEST_DATABASE_URL="postgresql://app_user:PASSWORD@ep-branch-pooler.region.aws.neon.tech/neondb?sslmode=require" npm test
```

---

## Deploying to Vercel

1. Push the repository to GitHub.
2. Import the repository into Vercel.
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

1. Generate local VAPID keys:

   ```bash
   npx web-push generate-vapid-keys
   ```

2. Add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (e.g. `mailto:you@example.com`), and `CRON_SECRET` (16+ random chars) to `.env` and Vercel Environment Variables.
3. In **Settings → Notifications & Daily Reminders**, tap **Enable notifications** and use **Send test notification** to verify delivery. Notifications include quick action buttons (`+250 ml water` and `Open checklist`).
4. `vercel.json` schedules `15 15 * * *` (15:15 UTC = 20:45 `Asia/Kolkata`).

---

## Project Docs

- **Product Spec & Guardrails:** [MASTER_SPEC.md](MASTER_SPEC.md)
- **Architecture & Batch Decisions:** [docs/DECISIONS.md](docs/DECISIONS.md)
- **Review & Feature Roadmap:** [docs/REVIEW_AND_PROPOSALS.md](docs/REVIEW_AND_PROPOSALS.md)
- **Vercel + Neon Deployment Guide:** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- **Android Health Connect / NoiseFit PoC:** [docs/HEALTH_CONNECT_POC.md](docs/HEALTH_CONNECT_POC.md)
