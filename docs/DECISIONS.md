# Architecture & Dependency Decisions

This document records the technical choices, free-tier limits, documentation URLs checked, and every dependency added to Dinachari.

## 1. Platform & Hosting Choices

| Choice | Reason | Free-Tier Limits Found | Documentation Checked |
|---|---|---|---|
| **Monorepo (`web/` + `api/`)** | Keeps frontend PWA and Express backend cleanly separated with shared root scripts (`npm run dev`, `npm run test`, `npm run build`). | N/A | N/A |
| **Vercel Hobby** (`vercel.json` with `@vercel/static-build` + `@vercel/node` for `api/index.ts`) | Serves `web/dist` over CDN and routes `/api/*` to Express running as a single Vercel Function. `api/src/app.ts` stays framework-standard Express so `api/src/server.ts` can run on any Node host (Render, Fly.io, Railway, VPS) without code changes. | Personal, non-commercial only. Max function duration: **300s (5 min)**, fixed **2 GB / 1 vCPU**, **4 CPU-hours** active CPU/month, **360 GB-hours** provisioned memory/month, **1,000,000** invocations/month. | [Vercel Express Docs](https://vercel.com/docs/frameworks/backend/express), [Vercel Functions Limits](https://vercel.com/docs/functions/limitations) |
| **Neon Free (PostgreSQL)** | Serverless Postgres with hard limits and **no overage billing / no credit card required**. Uses pooled `DATABASE_URL` (`-pooler`) for runtime queries and `DIRECT_URL` (unpooled) for Prisma Migrate. | **100 CU-hours/month**, autoscale up to **2 CU**, scale-to-zero after **5 minutes** of inactivity, **1 GB** storage, up to **10 branches**. Pooled endpoint supports up to **10,000** client connections; direct endpoint bounded by Postgres `max_connections` (~112 on 0.25 CU). | [Neon Plans](https://neon.tech/docs/introduction/plans), [Neon + Prisma Guide](https://neon.tech/docs/guides/prisma) |
| **Google OIDC (Authorization Code + PKCE)** | Handled server-side with `openid email profile` scopes only (no Gmail/Drive/Calendar scopes). State and nonce stored in an HMAC-signed `httpOnly` cookie; ID tokens verified against Google's JWKS. | **Testing mode**: max **100** allowlisted test users, no verification needed. **Production mode**: **unlimited** users; because only basic `openid email profile` scopes are requested, no Google OAuth app verification is required. | [Google OAuth Consent Screen](https://support.google.com/cloud/answer/10311615) |
| **PostgreSQL Row Level Security (RLS)** | Enabled **and forced** (`FORCE ROW LEVEL SECURITY`) on `user_profiles` and `sessions`. Because Neon's default owner role belongs to `neon_superuser` (which has `BYPASSRLS` and ignores all RLS policies even with `FORCE ROW LEVEL SECURITY`), a migration creates a restricted SQL role `app_user` (`NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`) for runtime `DATABASE_URL` queries, while `DIRECT_URL` keeps the owner role for migrations and seeding only. At API boot, `assertNonBypassRlsRole()` queries `pg_roles` for `current_user` and refuses to start if `rolsuper` or `rolbypassrls` is true. Every request wraps DB access in `prisma.$transaction` with `SELECT set_config('app.current_user_id', $userId, true)` (transaction-local, safe with Neon PgBouncer transaction pooling). Session lookup before `userId` is known uses `app.current_session_token_hash`. | Included in PostgreSQL / Neon Free. | [Neon Managing Roles](https://neon.com/docs/manage/roles), [Prisma RLS with PgBouncer](https://www.prisma.io/docs/orm/prisma-client/queries/transactions) |
| **CSRF & Rate Limiting** | State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) verify `Origin` against `APP_URL` and match `X-CSRF-Token` header against the `dinachari_csrf` cookie. Auth routes are rate-limited (60 req / 15 min per IP). | Built into Express / open-source packages. | N/A |

## 2. Dependencies Added (Open-Source)

### Root
- `concurrently` (MIT, free): Runs `api` and `web` dev servers together with `npm run dev`.

### API (`api/`)
- `express` (MIT, free): Portable Node HTTP framework for API routes.
- `zod` (MIT, free): Startup environment variable validation and request boundary validation.
- `@prisma/client` & `prisma` (Apache-2.0, free): Type-safe PostgreSQL ORM and schema migrations.
- `jose` (MIT, free): Standard Web Crypto JWT verification for Google OIDC ID tokens against Google's JWKS.
- `cookie-parser` (MIT, free): Parses `httpOnly` session, OAuth transaction, and CSRF cookies.
- `express-rate-limit` (MIT, free): Protects `/api/auth/*` endpoints from brute-force/abuse.
- `dotenv` (BSD-2-Clause, free): Loads root `.env` during local development.
- `tsx`, `typescript`, `vitest`, `supertest`, `@types/*` (MIT/Apache-2.0, free, dev-only): TypeScript execution, typechecking, and API integration testing.

### Web (`web/`)
- `react`, `react-dom`, `react-router-dom` (MIT, free): Lightweight SPA routing and UI.
- `zod` (MIT, free): Client-side step validation matching the API schemas without duplicating validation logic patterns. Already used by `api/`; no paid service or billing details required.
- `lucide-react` (ISC, free): Tree-shakeable outline icons imported individually for navigation, theme toggle, and UI controls; no billing or external network calls.
- `tailwindcss`, `@tailwindcss/vite` (MIT, free): Utility-first CSS with minimal production CSS output.
- `vite`, `vite-plugin-pwa`, `typescript`, `vitest` (MIT, free, dev-only): Fast bundling, web app manifest, and minimal service worker (`navigateFallbackDenylist` excludes `/api/` so OAuth redirects are never intercepted).

## 3. Nutrition Calculations, Constants & Cited Sources (Phase 1B-1)

All domain calculations in `api/src/domain/nutrition.ts` are pure functions, labelled as estimates (`isEstimate: true`) with an explicit `origin` (`CALCULATED`, `STANDARD_REFERENCE`, `USER_SET`, `AI_SUGGESTED`), and never presented as medical advice or prescriptions. No new npm dependencies were added.

| Metric / Target | Formula or Constant | Safety & Scope Rules | Cited Source |
|---|---|---|---|
| **BMI & Category** | `weightKg / (heightCm / 100)^2` (rounded to 2 decimals). WHO adult categories: `< 18.5` Underweight, `18.5–24.99` Normal, `25.0–29.99` Overweight, `>= 30.0` Obesity. | Ages **20+** only (`null` + limitation note for ages `< 20`). Includes note on WHO Asia-Pacific thresholds (overweight `23.0`, obesity `25.0`). | [WHO Adult BMI](https://www.who.int/data/gho/data/themes/topics/topic-details/GHO/body-mass-index) |
| **BMR** | Mifflin-St Jeor: `10 × weightKg + 6.25 × heightCm − 5 × ageYears + 5` (MALE) or `− 161` (FEMALE). | If `sexForEquations` is omitted, returns both female and male values as a range; never guesses. | Mifflin MD et al., *Am J Clin Nutr* 1990;51(2):241–247 |
| **TDEE** | `BMR × multiplier`: Sedentary `1.2`, Light `1.375`, Moderate `1.55`, Very `1.725`, Extreme `1.9`. | Preserves range if BMR is a range. | Standard Harris-Benedict / Mifflin activity multipliers |
| **Energy Target (`KCAL`)** | Conservative adjustment capped under ~0.5 kg/week (~500 kcal/day): `GAIN` = `TDEE + 300`, `LOSE` = `max(1200, TDEE − 400)`, `MAINTAIN` = `TDEE`. | Suppressed for `ageYears < 18`, `specialisedNeedsFlag = true`, and `BMI < 18.5` with `LOSE` (offers `MAINTAIN` or `GAIN`). | [NHS Weight Loss Guidance](https://www.nhs.uk/live-well/healthy-weight/managing-your-weight/tips-to-help-you-lose-weight/), [NIH Obesity Guidelines](https://www.nhlbi.nih.gov/health/educational/lose_wt/recommen.htm) |
| **Protein (`PROTEIN_G`)** | `Math.round(weightKg × 0.83)` g/day (`CALCULATED`). | Suppressed when `specialisedNeedsFlag = true`. | [ICMR-NIN Dietary Guidelines for Indians (2024)](https://www.nin.res.in/dietaryguidelines/pdfjs/locale/DGI07052024P.pdf) (Adult RDA 0.83 g/kg/day) |
| **Dietary Fibre (`FIBRE_G`)** | `25` g/day (`STANDARD_REFERENCE`, conservative lower end of 25–30 g/day). | Suppressed when `specialisedNeedsFlag = true`. | [ICMR-NIN Dietary Guidelines for Indians (2024)](https://www.nin.res.in/dietaryguidelines/pdfjs/locale/DGI07052024P.pdf) |
| **Water (`WATER_ML`)** | `2000` ml/day (`STANDARD_REFERENCE`, general default ≈ 8 × 250 ml glasses/day; guideline advises 8–12 glasses/day). | Suppressed when `specialisedNeedsFlag = true`. | [ICMR-NIN Dietary Guidelines for Indians (2024)](https://www.nin.res.in/dietaryguidelines/pdfjs/locale/DGI07052024P.pdf) |
| **Fruits (`FRUIT_SERVINGS`)** | `1` serving/day (`100` g/day, `STANDARD_REFERENCE`). | Suppressed when `specialisedNeedsFlag = true`. | [ICMR-NIN Dietary Guidelines for Indians (2024)](https://www.nin.res.in/dietaryguidelines/pdfjs/locale/DGI07052024P.pdf) |
| **Vegetables (`VEG_G`)** | `400` g/day (`100 g` GLV + `250 g` other + `50 g` roots/tubers, `STANDARD_REFERENCE`). | Suppressed when `specialisedNeedsFlag = true`. | [ICMR-NIN Dietary Guidelines for Indians (2024)](https://www.nin.res.in/dietaryguidelines/pdfjs/locale/DGI07052024P.pdf) |
| **Dairy (`DAIRY_ML`)** | `300` ml/day milk/curd (`STANDARD_REFERENCE`, adaptable for vegan/lactose-intolerant diets). | Suppressed when `specialisedNeedsFlag = true`. | [ICMR-NIN Dietary Guidelines for Indians (2024)](https://www.nin.res.in/dietaryguidelines/pdfjs/locale/DGI07052024P.pdf) |

## 4. Design System & Theme Tokens (Phase 1B-3)

- **Typography:** System font stack (`system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`) for zero network font weight and fast rendering on mid-range Android devices.
- **Route code splitting:** `/onboarding` and `/settings` are lazy-loaded via `React.lazy` so the initial landing bundle stays small.
- **Colour Palette & WCAG AA Contrast Ratios:**

| Token | Light Mode | Dark Mode | WCAG AA Contrast Check |
|---|---|---|---|
| `--bg-canvas` / `--bg-surface` | `#f6f8f7` / `#ffffff` | `#0b1210` / `#131d19` | Base surfaces |
| `--text-primary` | `#111c18` | `#f1f5f3` | **17.5:1** (light on `#ffffff`), **15.6:1** (dark on `#131d19`) |
| `--text-secondary` | `#475951` | `#b4c4bc` | **7.2:1** (light on `#ffffff`), **9.3:1** (dark on `#131d19`) |
| `--text-muted` | `#5c6f66` | `#8fa399` | **5.1:1** (light on `#ffffff`), **6.0:1** (dark on `#131d19`) |
| `--accent` (with `#ffffff` text) | `#0f766e` | `#0f766e` | **5.4:1** (white on `#0f766e`) |
| `--accent-ink` | `#0f5c55` | `#5eead4` | **7.9:1** (light on `#ffffff`), **11.9:1** (dark on `#131d19`) |
| `--secondary` / `--secondary-ink` | `#b45309` / `#92400e` | `#f59e0b` / `#fcd34d` | **6.4:1** (light `#92400e` on `#fef3c7`), **10.7:1** (dark `#fcd34d` on `#2d210a`) |

## 5. Daily & Weekly Dashboard Architecture (Phase 1C)

- **No new dependencies:** All timezone date math (`Intl.DateTimeFormat`), Monday-to-Sunday week boundaries, and the 7-day habit completion grid use standard Web/Node APIs and CSS Grid, avoiding Recharts or date library bundle weight on the Home screen.
- **Idempotent logging:** `habit_logs` and `hydration_entries` enforce `UNIQUE (user_id, client_request_id)` in Postgres so rapid double-taps or network retries return the existing row without duplicating counts.
- **Timezone & date window:** Server computes the user's `today` using `UserProfile.timezone` (default `Asia/Kolkata`) via `Intl.DateTimeFormat` and restricts dashboard viewing/editing to `[today - 14 days, today]`.
- **Historical water targets:** `GET /api/dashboard?date=YYYY-MM-DD` resolves `WATER_ML` from the latest `NutritionTarget` row whose `effectiveFrom` local date is `<= date`, preserving historical targets when a user updates their water goal.
- **No combined health score:** Daily progress displays `"X of Y done"` with a segmented bar (one segment per habit).

## 6. Shared Nutrition Database & Custom Foods (Phase 2A)

- **No new dependencies:** Search ranking, nutrient unit conversion, and `DateNavigator` reuse existing packages (`zod`, `lucide-react`, Prisma, React).
- **Schema & RLS design:**
  - `nutrients` is a read-only lookup table (`SELECT` only for `app_user`).
  - `foods` supports shared foods (`owner_user_id IS NULL`) and user-owned custom foods (`owner_user_id = user_id`). RLS permits `app_user` to `SELECT` shared + own foods, and `INSERT/UPDATE/DELETE` only rows where `owner_user_id = current_user_id`. Child tables (`food_nutrient_values`, `food_nutrition`, `food_servings`) inherit the same ownership rules via `EXISTS (...)` RLS policies.
  - Missing `food_nutrient_values` rows represent **unknown** (`null`), never `0`. `sumNutrients()` reports `missingCounts` per nutrient so the UI can flag incomplete data honestly.
- **Data Sources & Licences:**
  - **USDA FoodData Central** ([https://fdc.nal.usda.gov/](https://fdc.nal.usda.gov/)): **CC0 1.0 Universal (Public Domain)** — permits copying, modifying, and building products with no permission required. Used for single-ingredient foods (eggs, chicken, fish, milk, curd, paneer, fruits, vegetables, pulses, grains, nuts/seeds).
  - **Indian Nutrient Databank (INDB)** ([https://www.anuvaad.org.in/](https://www.anuvaad.org.in/), *Current Developments in Nutrition*, 2024): **CC BY 4.0** — permits sharing and adapting with attribution. Used alongside standard home-style PG recipe estimates (`confidence = ESTIMATED_RECIPE`) for prepared South Indian dishes (idli, dosa, sambar, bele saru, upma, baths, palya, curries).
  - **ICMR-NIN IFCT 2017** was **not** copied because its copyright statement prohibits storing or reproducing its tables in an electronic format to create a product without prior written permission.
- **Food safety:** Raw sprouts are excluded from the shared seed; only cooked green gram sprouts are included.

## Phase 2B — Meal Tracker

- **Conservative habit-credit rules:** Habit credits are only suggested when a meal contains foods whose exact `FoodCategory` matches the rule and meets the minimum basis threshold (`PROTEIN` ≥ 50 g, `DAIRY` ≥ 100 ml/g, `FRUIT` ≥ 80 g, `VEGETABLE` ≥ 50 g, `PULSE` ≥ 50 g, `NUTS_SEEDS` ≥ 20 g; plus name-filtered weekly habits `leafy_greens`, `soya_chunks`, `chicken_or_fish`). `PREPARED_DISH` items never auto-credit vegetable or protein habits.
- **Explicit user confirmation:** Meal logging never silently ticks habits; suggestions are returned to the user for explicit confirmation, which writes `HabitLog` rows with `source = 'MEAL'` and `mealId`. Deleting or replacing items on a meal removes its linked `HabitLog` rows.
- **Separate meal feeling scales:** `satisfaction` (1 = Not satisfied .. 5 = Completely satisfied), `fullness` (1 = Still hungry .. 5 = Overfull), and optional `appetite` (1 = No appetite .. 5 = Very hungry) are stored and displayed separately and never merged into one score.
- **Charts dependency:** Added `recharts` (MIT license, free) in `web/` for 7-day protein and meal-feeling charts, lazy-loaded inside `InsightsPage.tsx` so the main bundle stays small.

## Phase 3A — Pop-up Layout, Weight, Sleep, Sunlight & Daily Check-in

- **Responsive `Sheet` component:** Uses `position: fixed`, `max-h-[92dvh]` (mobile bottom sheet) and `sm:max-h-[90dvh]` + `sm:w-[min(640px,calc(100vw-32px))]` (desktop centred dialog), sticky header/footer, single scrolling body (`overscroll-contain`), body scroll lock, Escape close, and focus trap/restore. Meal food search opens as a full-height step inside the sheet instead of a nested scroll box.
- **Circular mean for sleep times:** `circularMeanTimeMinutes` averages bedtimes and wake times on the 24-hour circle (`atan2(mean(sin θ), mean(cos θ))`) so bedtimes around midnight (e.g. 23:30 and 00:30) average to 00:00 rather than 12:00.
- **Weight habit reconciliation:** Logging a weight entry writes a derived `HabitLog` (`habitKey = 'weight_recordings'`, `source = 'SYSTEM'`, `sourceRecordId = weightEntry.id`). `aggregateHabitQuantitiesByDate` ensures derived entries on a date count without adding manual `+1` taps on the same date, preventing double counting. Deleting the weight entry deletes the derived `HabitLog`.
- **Mobile navigation overflow:** The mobile bottom bar shows up to 5 items (4 primary tabs + a `"More"` button that opens a `Sheet` for `Foods` and `Settings`), keeping all 6 destinations accessible on desktop sidebar and mobile without crowding.
- **Dependencies:** No new runtime dependencies added in Phase 3A (reused `recharts` and `lucide-react`).

## Phase 3B — Supplements, Workouts & Fitness Progress

- **Supplement composition & separation:** Supplements store user-configured `SupplementIngredient` rows with heterogeneous units (`mcg`, `mg`, `IU`, `g`, `ml`, custom). Supplement ingredient consumption is aggregated separately from dietary food nutrients and never auto-combined or used to diagnose deficiencies. Overlapping ingredients across active supplements are surfaced transparently for label review.
- **Supplement schedule & intake semantics:** `SKIPPED` intakes never count as `TAKEN`; scheduled doses never auto-mark as `TAKEN`. In-app pending/due states are computed on the server from user timezone + schedule frequency/weekdays; no paid notification service is used.
- **Workout habit reconciliation:** Completed `STRENGTH` sessions (`WorkoutSession.category = 'STRENGTH' && status = 'COMPLETED'`) create a single derived `HabitLog` (`habitKey = 'strength_training'`, `source = 'SYSTEM'`, `sourceRecordId = session.id`), regardless of how many exercises/sets the workout contains. Editing, changing category away from `STRENGTH`, marking incomplete/cancelled, or deleting removes/updates the derived `HabitLog`. `aggregateHabitQuantitiesByDate` prevents double-counting with manual taps on the same date.
- **Offline queue:** Added a lightweight `localStorage` outbox (`web/src/lib/offlineQueue.ts`) for offline supplement intake and workout logging, relying on `clientRequestId` idempotency so reconnection sync never creates duplicates.
- **Zero-cost dependencies:** No new packages or paid services were added in Phase 3B.

## Phase 4 — Notifications, Daily Reminders & Scheduler

- **Web Push library:** Added `web-push` (BSD-3-Clause, free, no paid service) and `@types/web-push` in `api/` for VAPID-authenticated Web Push delivery.
- **Vercel Hobby Cron verification (verified 2026-11-27):**
  - Legacy Vercel Cron Jobs on Hobby are limited to **once per day** (`https://vercel.com/docs/cron-jobs/usage-and-pricing`) and run in **UTC** with hour-level jitter.
  - `20:45 Asia/Kolkata` (`UTC+05:30`, no DST) maps to `15:15 UTC`, configured in `vercel.json` as `"schedule": "15 15 * * *"` hitting `/api/internal/cron/dispatch-reminders` with `Authorization: Bearer $CRON_SECRET`.
  - Limitation: A once-daily Hobby cron reliably supports the primary `20:45 Asia/Kolkata` reminder (subject to Vercel Hobby's hour-level execution window), but cannot guarantee arbitrary per-user local times across other timezones. The `ReminderScheduler` interface (`VercelCronTrigger`, `ManualDevelopmentTrigger`, `FutureSelfHostedTrigger`) keeps the trigger swappable.
- **Web Push & Service Worker references (verified 2026-11-27):**
  - MDN Push API (`https://developer.mozilla.org/en-US/docs/Web/API/Push_API`)
  - MDN Notifications API (`https://developer.mozilla.org/en-US/docs/Web/API/Notifications_API`)
  - MDN Service Worker `push` & `notificationclick` (`https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/push_event`)
- **Daily review suppression & dedupe:** `DailyReview` tracks explicit user completion (`"Today's data reviewed"`). When completed for `logDate`, `DAILY_LOG_REVIEW` is suppressed (`SKIPPED_REVIEWED`). `NotificationDelivery` prevents duplicate dispatches per `(userId, reminderId, logDate)` while supporting multiple device subscriptions per user. HTTP 404/410 responses from push services deactivate expired subscriptions.

## Phase 5 — Inventory Ledger, Grocery List, Food Expenses & Predictive Depletion

- **Append-only inventory ledger:** `InventoryLedgerEntry` records every stock change (`PURCHASE`, `CONSUMPTION`, `ADJUSTMENT`, `EXPIRED_WASTE`). Current stock is always derived via `SUM(quantityDelta)` (`computeCurrentStock`), never overwritten directly.
- **Deduplicated meal-to-inventory deduction:** When an `InventoryItem` is linked to a `Food` with `autoDeductOnMeal = true` and a matching basis unit (`g`/`ml`), logging a `MealItem` appends one `CONSUMPTION` ledger entry enforced by a partial unique index `(user_id, meal_item_id) WHERE meal_item_id IS NOT NULL`. Editing or deleting the meal appends a compensating `ADJUSTMENT` entry so the ledger remains append-only.
- **Predictive depletion:** `predictDepletion` computes average daily consumption over a 14-day lookback window and labels all run-out dates and days remaining as estimates.
- **Zero-cost dependencies:** No new packages or paid services were added in Phase 5.

## Bug A & Bug B Rectifications + Phase 6 — Weekly & Monthly Analytics

- **Bug A (`Sheet` focus jump):** `Sheet` in `web/src/components/ui/Overlays.tsx` previously included `onClose` in the `useEffect` dependency array. Parent re-renders on every keystroke recreated `onClose`, re-running cleanup (`previousFocusRef.current?.focus()`) and initial-focus logic. Fixed by storing `onClose` in `onCloseRef` and keying the effect solely on `[open]` with a `wasOpenRef` transition guard.
- **Bug B (Notifications enable/schedule error):**
  1. `NotificationSettingsSection` fired `GET /api/notifications/preferences` and `GET /api/reminders` concurrently via `Promise.all`; on first visit, both ran `ensureDefaultNotificationSetup` simultaneously and raced on `notificationPreference.create` (`P2002` unique violation -> 500 `"An unexpected error occurred"`). Fixed by making `ensureDefaultNotificationSetup` idempotent with `upsert`.
  2. Added `PUT /api/reminders/:id` alongside `PATCH /api/reminders/:id`, normalized `HH:MM:SS` time inputs to `HH:MM`, disabled the browser-push button when VAPID keys are absent while keeping in-app reminder schedules active, and surfaced actual API errors on all inline action buttons.
- **Phase 6 Weekly & Monthly Analytics:**
  - Pure aggregation in `api/src/domain/analytics.ts` reuses `getMondayToSundayWeek`, `sumNutrients`, `circularMeanTimeMinutes`, and `summarizeMonthlyExpenses` with no blended "health score" and no medical advice.
  - Minimum-data guards return `null` for 0-entry averages and set `hasEnoughData` (`>= 5` active days weekly, `>= 10` monthly). `SKIPPED` supplement logs are never counted as `TAKEN`.
  - Served via RLS-scoped `GET /api/analytics/weekly`, `GET /api/analytics/monthly`, and `GET /api/analytics/export`, with lazy-loaded Recharts period charts and client-side JSON/CSV export in `InsightsPage.tsx`.

## Phase 7 — AI Food Assistant (Groq Text, Voice & Photo with Explicit Confirmation)

- **Swappable provider (`AiFoodProvider`):** `GroqFoodProvider` uses native Node `fetch` against Groq's OpenAI-compatible API (`/openai/v1/chat/completions` and `/models`). Model IDs are read from `GROQ_TEXT_MODEL` / `GROQ_VISION_MODEL` env vars with a cached `/models` lookup fallback, never hardcoded. `GROQ_API_KEY` stays strictly server-side.
- **Privacy (zero photo retention):** Plate photos are compressed client-side via Canvas (`<= 1024px`, JPEG), sent in memory as base64 to `POST /api/ai/estimate-photo`, forwarded to Groq, and discarded immediately after the response—never written to disk, database, or object storage.
- **Voice input:** Uses the browser's native Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) and hides the mic button when unsupported.
- **Confirmation-gated & quota-capped:** AI estimation never creates `Meal` rows automatically. Users review, match/edit quantities against Dinachari's `Food` DB, and confirm (`POST /api/meals` with `source = AI_CONFIRMED`), followed by the existing habit-credit flow. Per-user daily usage is tracked in RLS-enforced `ai_usage_logs` (`AI_DAILY_USER_LIMIT`, default `10/day`) with clean fallback to manual meal logging when unconfigured or capped.

## Groq 404 Rectification & Phase 8 — Wearable Integration (Health Connect / NoiseFit)

- **Groq `404` rectification:** `GroqFoodProvider` now caches `GET https://api.groq.com/openai/v1/models` (15-minute TTL), automatically falls back to an active chat/vision model from `/models` if a configured model returns `404 model_not_found`, omits `response_format` on vision requests (where some vision models reject `json_object`), and exposes `activeTextModel` / `activeVisionModel` on `GET /api/ai/status`.
- **Wearable architecture (zero-cost PWA):** Browser PWAs on Android 13 cannot call native Health Connect APIs directly, so Dinachari provides a normalized JSON/CSV import pipeline (`POST /api/wearables/import/preview` + `confirm`, `GET /api/wearables/history`, `GET/POST /api/activity`) ready for file exports or a native Health Connect companion bridge (`docs/HEALTH_CONNECT_POC.md`).
- **Deduplication & manual protection:** Partial unique indexes `(user_id, source, external_id) WHERE external_id IS NOT NULL` on `daily_activity_summaries`, `weight_entries`, `sleep_entries`, and `workout_sessions` prevent duplicate imports, and `classifyWearableImport` skips any record conflicting with an active `MANUAL` entry.

## Phase 9 — Offline Polish, Privacy Export/Deletion & Deployment Hardening

- **IndexedDB offline outbox:** `web/src/lib/offlineQueue.ts` uses native `indexedDB` (`dinachari_offline_v1`) with automatic migration/fallback to `localStorage` and deduplicates by `(endpoint, clientRequestId)`. `AppShell.tsx` surfaces a non-intrusive offline/pending-sync banner with auto-flush on `online` and manual `"Sync now"`.
- **Full data export & cascade-safe account deletion:** `GET /api/account/export` exports all user-owned tables inside `withUserDb` (excluding `Session.tokenHash`). `DELETE /api/account` requires `{ confirmText: "DELETE" }`, clears `Meal` / `MealTemplate` / `WorkoutSession` / `WorkoutTemplate` before deleting `User` so `Restrict` FKs on `Food`/`Exercise` never block cascade deletion, and clears auth cookies.
- **Security headers & deployment:** `api/src/app.ts` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Permissions-Policy`. `GET /api/health` reports `{ ok: true, db: "connected" | "error" }`. `vercel.json` sets `Cache-Control: no-cache, no-store, must-revalidate` on `/sw.js`. See `docs/DEPLOYMENT.md`.

## Batch 1 — Findings Resolution, Profile Editing & Mobile/Offline Hardening

- **Zero new dependencies:** All Batch 1 fixes and enhancements (including Proposals **P01**, **P02**, and **P24**) use existing dependencies and standard Web/Node APIs only—no external paid APIs or added npm packages.
- **Database & transaction safety:**
  - `PUT /api/meals/:id` checks for existing `HabitLog` entries before inserting rather than catching `P2002` inside a PostgreSQL transaction (preventing PG `25P02` aborted transaction errors).
  - `DELETE /api/foods/:id` performs a soft delete (`isActive = false`) so historical meals referencing a custom food are preserved.
  - Idempotent writes (`POST /api/meals`, `/api/expenses`, `/api/weight`, `/api/sleep`, `/api/outdoor`, `/api/workouts`, `/api/supplement-intakes`, `/api/activity`) return `409 Conflict` if a matching `clientRequestId` belongs to a soft-deleted record instead of silently resurrecting or returning a deleted row.
  - `POST /api/notifications/subscriptions` validates relative same-origin `targetRoute` strings and maps cross-account endpoint collisions (`P2002`) to `409 ENDPOINT_CONFLICT`.
- **Single-transaction Home batching & Profile management (`P01`, `P02`):**
  - Added `GET /api/home-summary?date=YYYY-MM-DD` to load dashboard habits/hydration, meals summary, daily review status, due supplements, and pantry alerts inside one RLS-scoped `withUserDb` transaction (cutting Home screen round-trips from 5 to 1).
  - Added `GET /api/profile` and `PATCH /api/profile` (CSRF + auth + RLS protected) so users can edit name, body height, activity level, goal direction, diet, allergies, monthly budget, and PG/hostel setup in Settings, with optional target recalculation that preserves any `USER_SET` nutrition targets.
  - Onboarding now seeds initial `WeightEntry` (and optional `BodyMeasurement`) rows and persists `displayName`.
- **Domain accuracy:**
  - Inventory expiry alerts use FIFO lot consumption (`extractActiveExpiryDates`) so already-consumed old lots do not trigger false "Expired" badges, and meal-to-inventory auto-deduction (`convertMealAmountToInventoryUnit`) supports `kg`↔`g`, `L`↔`ml`, and food serving matches.
  - Habit aggregation (`aggregateHabitQuantitiesByDate`) reconciles `SYSTEM`, `MEAL`, and `MANUAL` logs without double-counting, aligns `fruits` (`>= 2`) and `DAILY`-only completion counts across dashboard and analytics, and narrows `leafy_greens` matching to actual leafy greens.
  - Analytics restricts workout counts to `COMPLETED` sessions, filters targets by `effectiveFrom <= endDate`, and surfaces wearable/manual daily activity metrics.
  - Reminders enforce scheduled time windows (`isReminderDueAtTime`), defer quiet-hours triggers for up to 3 attempts, and reject non-relative routes.
  - Wearable CSV parsing supports RFC-4180 quoted cells and rejects future dates; supplement ad-hoc intakes match scheduled doses 1-to-1.
- **PWA, Offline Queue & Mobile UX (`P24`):**
  - Fixed offline queue endpoints, preserved items on `401`/`403` (`authRequired`) and `5xx`, flagged permanent `4xx` failures (`status: "FAILED"` with `lastError`) for user review/dismissal in `AppShell`, and added cache-first `/assets/*` caching plus same-origin notification URL validation in `web/src/sw.ts`.
  - Code-split all `recharts` visualizations behind `React.lazy` wrappers with dark-theme tooltip styles.
  - Added `ConfirmSheet` across destructive actions, `todayIsoLocal()` to prevent UTC date-shift bugs, `aria-describedby` / `aria-labelledby` accessibility wiring, skip-to-main navigation, and full edit sheets for stock, grocery, and expense items in Pantry.
  - Expanded live PostgreSQL RLS tests (`api/tests/rls.live.test.ts`) to cover every user-owned parent and child table.

## Batch 2 — Everyday PG & Student Nutrition Superpowers & Modern UI Redesign

- **Zero new dependencies:** All Batch 2 features (**P03** PG Mess Menu Calendar, **P04** Rule-Based "What Should I Eat Next?", **P16** Multi-Add Food Picker & Copy Recent Meal, **P23** Food Favourites & PG Prep-Type Filtering) run entirely on the existing React/Vite/Tailwind + Express/Prisma/PostgreSQL stack with zero added npm packages.
- **Additive schema & strict RLS (`20261203000012_batch2_nutrition_superpowers`):**
  - Added `FoodPrepType` enum (`NO_COOK`, `KETTLE`, `STOVE`, `READY_TO_EAT`) and nullable `foods.prep_type` column (inferred transparently in `api/src/domain/messMenu.ts` for existing seeded foods).
  - Added 4 user-owned tables: `user_favorite_foods`, `mess_menus`, `mess_menu_slots`, and `mess_menu_slot_items` — each with `user_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, strict `current_setting('app.current_user_id', true)::uuid` isolation policies, `GRANT SELECT, INSERT, UPDATE, DELETE` to `app_user`, and coverage in `api/tests/rls.live.test.ts`.
- **PG / Hostel Mess Menu (`P03`):**
  - `GET/PUT /api/mess-menu`, `PUT/DELETE /api/mess-menu/slots`, `POST /api/mess-menu/seed-pg-starter`, and `POST /api/mess-menu/slots/:id/log` support 1–4 week rotating schedules, diet-aware South Indian PG starter generation, one-tap `"I ate this"` logging with frozen nutrient snapshots and idempotency, plus `"Edit before saving"` into `LogMealSheet`.
- **Rule-Based "What Should I Eat Next?" (`P04`):**
  - `GET /api/eat-next?date=YYYY-MM-DD` evaluates remaining daily protein/calorie/fibre gaps, `dietType`, `allergies`, `foodsAvoided`, PG living constraints (`livesInHostelOrPg`, `hasFridge`, `hasKettleOrCooking`), FIFO pantry stock + expiry urgency, today's unlogged mess menu slots, favourites, and remaining monthly ₹ budget entirely deterministically (`api/src/domain/eatNext.ts`). Never gives medical advice; clearly labels approximate values and softens copy when `specialisedNeedsFlag` is enabled.
- **Faster Meal Logging & Food Library Upgrades (`P16`, `P23`):**
  - Added `GET /api/foods/quick-picks`, `POST/DELETE /api/foods/:id/favorite`, `prepType` & `favoritesOnly` filters on `GET /api/foods`, and `GET /api/meals/recent-by-type`.
  - `LogMealSheet` now supports multi-selecting multiple foods in one pass (across `Search`, `Faves`, `Recent`, and `PG Easy` tabs), inline star pinning, one-tap `"Copy a recent meal"`, and prefilled drafts from Mess Menu / Eat Next.
- **Modern Mineral-Botanical UI & Responsive Redesign:**
  - Introduced `Bricolage Grotesque` display typography, `Plus Jakarta Sans` UI copy, `JetBrains Mono` tabular metrics (`.font-metric`), custom SVG `BrandMark`, custom SVG Daily Rhythm Ring, frosted compact mobile chrome (`≤15%` viewport height), spacious 2-column desktop workspace (`max-w-5xl` inside `max-w-7xl`), split editorial landing screen, and unboxed inline metadata discipline across light and dark themes.

## Live Watch Auto-Sync & Batch 3 — Packaged Foods, PG Recipes & Pantry Value

- **Zero new dependencies or cloud relays:** All Live Sync, Barcode Lookup, Recipe Builder, Auto-Grocery Planner, and Protein Value analytics run with zero new npm packages.
- **Automatic Live Watch Sync (`POST /api/wearables/live-sync`):**
  - Because Google Fit REST APIs are being retired, Android Health Connect is strictly on-device, and NoiseFit has no public consumer cloud API, Dinachari provides per-user hashed Bearer sync tokens (`wearable_sync_tokens` table with `ENABLE` + `FORCE ROW LEVEL SECURITY` and `app.current_sync_token_hash` lookup policy matching `sessions`).
  - Raw tokens (`dnc_live_...`) are shown once at creation, stored strictly as SHA-256 hashes, revocable anytime, and verified with timing-safe equality. Live pushes reuse the exact `classifyWearableImport` deduplication, manual-record-protection, and habit-reconciliation pipeline.
- **Packaged Food Barcode Scanner (`P05`):**
  - Uses native browser `window.BarcodeDetector` + camera stream on Android Chrome with automatic fallback to manual 8–14 digit barcode input.
  - Server-side `GET /api/foods/barcode/:code` validates `/^\d{8,14}$/`, queries the fixed Open Food Facts v2 endpoint (`https://world.openfoodfacts.org/api/v2/product/<code>.json`) with a 6s timeout, preserves missing nutrients as `null`, displays ODbL attribution (`Open Food Facts (ODbL)`), and requires explicit user review/confirmation before saving as a custom food.
- **PG-Room Kettle & Recipe Builder (`P06`):**
  - Added `recipes` and `recipe_ingredients` user-owned tables with strict RLS and `app_user` grants (`20261204000013_live_sync_and_batch3`).
  - `computeRecipeNutrition` rolls up total, per-serving, and per-100g macros while strictly honoring unknown-never-zero rules. Creating a recipe automatically creates a linked custom `Food` (`confidence: ESTIMATED_RECIPE`) so it is immediately loggable in `LogMealSheet` and discoverable by `EatNext`.
- **Smart Auto-Grocery Planner & Protein Value / Price History (`P07`):**
  - `POST /api/grocery-list/generate-from-plan` adds both low-stock/expiring pantry items and out-of-stock ingredients from saved recipes without duplicating pending grocery items.
  - `GET /api/inventory/value-insights` computes recurring item price history (`% vs prev`) and approximate `₹ per 10g protein` / `g protein per ₹100` rankings from linked grocery purchases (never fabricating protein numbers when food linkage is absent).

## Batch 4 — Flexible Life Modes, Custom Habits, Reflections, Workout PRs/Timer & Supplement Refills

- **Zero new dependencies:** All Batch 4 features (**P08** Flexible Life Modes, **P09** Missed-Habit Context Tags & Gentle Weekly Review, **P10** Workout PRs/Last-Session Hints/Rest Timer & Gentle Weight Checkpoints, **P17** Custom Habit Builder & Diet-Aware Packs, **P18** Multi-Dose Supplement Schedule Editor & Bottle Refill Countdown, **P22** Custom Water Bottle Presets) run strictly on existing React/Tailwind/Express/Prisma/PostgreSQL primitives with zero added npm packages.
- **Additive schema & strict RLS (`20261204000014_batch4_modes_habits_refills`):**
  - Added `LifeModeType` enum (`SICK_REST`, `EXAM_WEEK`, `TRAVEL`, `FESTIVAL_HOME`), `user_profiles.water_presets_ml`, `habit_definitions.is_custom` + `archived_at`, and optional bottle tracking columns (`servings_remaining`, `low_stock_threshold`, `linked_grocery_name`) on `supplements`.
  - Added 3 user-owned tables: `life_mode_periods`, `habit_skip_contexts`, and `weekly_reflections` — each with `user_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, strict `current_setting('app.current_user_id', true)::uuid` isolation policies, `GRANT SELECT, INSERT, UPDATE, DELETE` to `app_user`, and coverage in `api/tests/rls.live.test.ts`.
- **Gentle Life Modes & Reminder Suppression (`P08`):**
  - `GET/POST /api/life-modes` and `DELETE /api/life-modes/:id` let users activate calm life modes that soften Home Daily Rhythm messaging and optionally pause scheduled push reminders in `api/src/lib/scheduler.ts` (`pauseReminders = true`). `SICK_REST` mode explicitly reminds users to consult a qualified doctor if feeling unwell.
- **Neutral Skip Contexts & Weekly Reflection (`P09`):**
  - `POST/DELETE /api/habits/:key/skip-context` stores optional neutral tags (`Busy / Exams`, `Not served in PG`, `Out of stock`, `Low appetite`, `Travelling`, `Resting`) without guilt or streak pressure. `GET/PUT /api/reflections/weekly` summarizes most-steady habits and recurring context bottlenecks descriptively alongside personal weekly reflection notes.
- **Workout PRs, Rest Timer & Gentle Weight Checkpoints (`P10`):**
  - `computeExercisePrsAndLastSession` detects warmup-excluded PRs and last-session sets (`GET /api/workouts/exercise-hints` and `GET /api/workouts/dashboard`). `LogWorkoutSheet` embeds a timestamp-accurate docked SVG `RestTimerBar` (`60s / 90s / 120s / +15s`, optional `navigator.vibrate`). `computeGentleWeightCheckpoints` uses weekly rolling averages (never punishing daily water shifts) and hides loss checkpoints when `specialisedNeedsFlag` is enabled.
- **Custom Habits, Supplement Refills & Water Bottle Presets (`P17`, `P18`, `P22`):**
  - `POST /api/habits`, `PATCH /api/habits/:key`, and `POST /api/habits/apply-diet-pack` allow adding custom daily/weekly habits, pausing/restoring habits while preserving historical logs, and tailoring default habits to profile diet type.
  - Supplement `TAKEN` intakes auto-decrement `servingsRemaining`, edits reconcile deltas, deletions restore servings, and `POST /api/supplements/:id/add-to-grocery` creates duplicate-safe `SUPPLEMENT` grocery items in one tap.
  - `PATCH /api/profile` persists 2–4 custom ascending water presets (`waterPresetsMl`, 50–2000 ml) editable inline on Home's Water card.

## Batch 5, Nutrition Accuracy, Guest Mode, Guided Workout Coach & Multi-Language (EN / KN / HI)

- **Zero new dependencies:** All upgrades use native Web APIs (Web Speech API, Web Audio API, CSS `@media print`, SVG animations) and existing Express/Prisma/PostgreSQL primitives with zero added npm packages.
- **Activity- & Goal-Aware Protein & Diet Suggestions:**
  - Replaced hardcoded sedentary `0.83 g/kg` protein with activity- and goal-aware rates (`0.83–1.8 g/kg/day`) combining **ICMR-NIN 2024** baseline and **ACSM/ISSN** active adult ranges, with conservative adjusted reference weight when `BMI >= 30`, activity-scaled hydration (`2000 / 2500 / 3000 ml`), and quick g/kg presets in Settings.
  - Upgraded `buildEatNextRecommendations` to exclude dry/raw ingredients (e.g. `Soya Chunks (Dry)`), deduplicate food families, and scale practical portions (`2 ×` servings) when protein gaps are large. Seeded Whey Protein, Hung Curd, and Roasted Sattu plus Kannada & Hindi aliases.
- **Guest Mode, Neutral Watermarks, Conditional Budget & Contextual `?` Guides:**
  - Added "Explore as Guest" mode backed by stateless read-only public endpoints (`POST /api/public/estimate-targets`, `GET /api/foods/public`, `GET /api/public/workouts/guided-catalog`, `POST /api/public/workouts/preview-plan`); all personal logging and saving strictly requires Google Sign-In.
  - Removed all prefilled personal defaults across inputs in favor of neutral demo placeholders, hid the optional Monthly Food Budget input behind an explicit `"I have a limited monthly food budget"` toggle in Onboarding and Settings, and added `?` `HelpGuideButton` overlays (including step-by-step Google Fit, Health Connect, and NoiseFit live sync & JSON/CSV export instructions).
- **Personalized Guided Workout Planner & Live Animated Audio Coach:**
  - `api/src/domain/workoutPlans.ts` provides 30 coached exercises (with benefits, form rules, Inhale/Exhale breathing cues, and safety notes), 12 curated Trainer Library routines across **Strength, HIIT, Yoga, and Mobility**, equipment-aware weekly plan generation (**Home — No equipment**, **Home — Dumbbells/Bands**, **Full Gym**), and accurate estimated duration calculation (`estimateRoutineDurationMinutes`).
  - Plans are persisted per user inside an RLS-protected `WorkoutTemplate` row (`__DINACHARI_GUIDED_PLAN__`) without requiring new database tables. Users can freely reorder, swap, add, or remove exercises and edit sets/reps/rest with live completion time updates.
  - `GuidedWorkoutPlayer` pairs 17 `prefers-reduced-motion`-safe biomechanical SVG animations, circular timers, and a Web Speech + Web Audio live coach (countdowns, benefits, form rules, breathing cues in EN/KN/HI), and auto-logs finished sessions (`POST /api/workouts/guided-complete`) directly into `WorkoutSession` + `strength_training` habit tracking.
- **Full Multi-Language UI (`English`, `ಕನ್ನಡ`, `हिन्दी`), Voice Search & Pantry Unit Normalization (`P13`):**
  - Expanded `LanguageProvider`, `useI18n`, and `LanguageSwitcher` (`web/src/lib/i18n.tsx`) with page-wide translation across Home, Meals, Mess Menu, Health, Activity, Workouts, Insights, Foods, Pantry, Supplements, Settings, Onboarding, Landing, and Guest views, plus native browser Web Speech voice food search (`en-IN`, `kn-IN`, `hi-IN`).
  - Standardized Pantry stock/grocery units (`g`, `kg`, `ml`, `L`, `pcs`, `pack`, `scoops`, `bottle`, `dozen`), auto-synced units to linked food basis (`G`/`ML`), added human-readable unit formatting, and added compatible metric unit conversion (`g <-> kg`, `ml <-> L`) on inventory edits and grocery purchases (`convertCompatibleUnit`).
- **Batch 5 Roadmap Completion (`P11`, `P14`, `P20`, `P25`):**
  - **P11:** Added Web Push notification action buttons (`+250 ml water` quick-log action and `Open checklist`) in `web/src/sw.ts`.
  - **P14:** Enhanced wearable CSV parsing (`api/src/domain/wearables.ts`) to auto-detect Google Fit Takeout `Daily activity metrics.csv` exports and extract deduplicated workout sessions alongside daily activity metrics.
  - **P20:** Added `POST /api/account/restore` (`preview` and safe idempotent `restore` modes) and a Backup Preview & Restore panel inside `Settings → Data & Privacy`.
  - **P25:** Added descriptive Routine Pattern Explorer metrics (`breakfastVsProtein`, `workoutVsHydrationAndEnergy`, `outsideFoodSpendShare`) to `computePeriodAnalytics` and surfaced them in `InsightsPage.tsx`.
- **PWA Shortcuts, Body Measurement Trends & Printable PDF Reports:**
  - Added PWA launcher shortcuts in `vite.config.ts`, an optional Body Measurement Trends chart in `HealthCharts.tsx`, and a clean `@media print` / Print-to-PDF button in `InsightsPage.tsx`.




