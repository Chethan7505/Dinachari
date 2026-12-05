# Dinachari — Full Codebase Review & Expansion Proposals

> **Scope:** Read-only architectural, product, UX, security, and data-integrity audit of Phases 1–9 (as of current localhost codebase) plus 25 expansion proposals and a 5-batch roadmap. No application code was changed during this review.
>
> **Git / Branching note:** This workspace does not include a `.git` directory or remote credentials, so a `studio/<topic>` branch could not be created or pushed to `https://github.com/Chethan7505/Dinachari` from here. Once you approve Stage 2 batches, changes can be committed to a `studio/<topic>` branch locally or via export.

---

## 1. Module-by-Module Inventory

Dinachari is a TypeScript monorepo (`@dinachari/api` + `@dinachari/web`) built on React 19 + Vite 6 + Tailwind v4 PWA, Express 4, Prisma 6, PostgreSQL (Neon with `app_user` + `ENABLE`/`FORCE ROW LEVEL SECURITY` on 35 user-owned tables across 12 additive migrations), and Vercel Hobby.

| Module | Backend (`api/src/`) | Prisma Tables (RLS-protected unless noted) | Frontend (`web/src/`) | Current Status & Notes |
| --- | --- | --- | --- | --- |
| **Auth, Sessions & Security** | `routes/auth.ts`, `lib/oidc.ts`, `lib/crypto.ts`, `middleware/auth.ts`, `middleware/csrf.ts`, `db.ts`, `env.ts` | `users` *(auth-lookup table, unscoped)*, `sessions`, `oauth_states` | `App.tsx` (`LandingPage`), `lib/api.ts` | Google OIDC + PKCE, opaque SHA-256 session cookies (`HttpOnly`, `SameSite=Lax`), double-submit CSRF cookie, startup non-bypass RLS role guard (`assertNonBypassRlsRole`). |
| **Onboarding, Profile & Targets** | `routes/onboarding.ts`, `routes/profile.ts`, `routes/targets.ts`, `domain/nutrition.ts` | `user_profiles`, `body_metrics`, `nutrition_targets` | `pages/OnboardingWizard.tsx`, `pages/SettingsPage.tsx`, `lib/onboardingSchema.ts` | 6-step onboarding with Mifflin-St Jeor + Indian BMI note + specialised-needs suppression. Profile is read-only after onboarding (no `PATCH /api/profile`). |
| **Dashboard, Habits & Hydration** | `routes/dashboard.ts`, `domain/habits.ts` | `habits`, `habit_logs`, `water_logs` | `pages/HomePage.tsx`, `components/ui/DateNavigator.tsx` | 11 default habits (6 daily, 5 weekly), protein alternative tags, hydration quick-adds, 14-day editable window, `Asia/Kolkata` timezone helpers. |
| **Foods Library** | `routes/foods.ts`, `domain/foods.ts`, `prisma/seedFoodsData.ts` | `nutrients` *(shared)*, `foods`, `food_nutrition`, `food_nutrient_values`, `food_servings` | `pages/FoodsPage.tsx` | Seeded Indian / South Indian / Bengaluru PG foods + user custom foods with servings and confidence badges (`STANDARD`, `LABEL`, `ESTIMATED_RECIPE`). |
| **Meals & Templates** | `routes/meals.ts`, `domain/meals.ts`, `lib/inventoryDeduction.ts` | `meals`, `meal_items`, `meal_templates`, `meal_template_items` | `pages/MealsPage.tsx`, `components/LogMealSheet.tsx` | Meal logging with servings, ratings, unknown-nutrient preservation, meal templates, suggested habit credits, optional pantry auto-deduction. |
| **AI Food Estimation** | `routes/aiFood.ts`, `domain/aiFood.ts`, `lib/ai/groqProvider.ts`, `lib/ai/types.ts` | `ai_usage_logs` | `components/AiFoodEstimateSheet.tsx`, `lib/imageUtils.ts` | Groq free-tier text + vision estimation with user-confirmation preview and daily per-user quota (`AI_DAILY_USER_LIMIT`). Currently broken food picker (see Finding C2). |
| **Body, Sleep, Outdoor & Check-ins** | `routes/health.ts`, `domain/health.ts` | `weight_entries`, `body_measurements`, `sleep_entries`, `outdoor_entries`, `daily_checkins` | `pages/HealthPage.tsx` | Weight with 7-day rolling avg, body tape measurements, midnight-crossing sleep duration, outdoor minutes, energy/appetite/wellness check-ins. |
| **Supplements** | `routes/supplements.ts`, `domain/supplements.ts` | `supplements`, `supplement_ingredients`, `supplement_schedules`, `supplement_intakes` | `pages/SupplementsPage.tsx`, `components/SupplementSheet.tsx` | Custom user-entered supplements, daily/weekly/as-needed schedules, taken/skipped status, neutral ingredient totals. |
| **Workouts & Exercises** | `routes/workouts.ts`, `domain/workouts.ts` | `exercises`, `workout_sessions`, `workout_exercises`, `workout_sets`, `workout_templates`, `workout_template_exercises` | `pages/WorkoutsPage.tsx`, `components/LogWorkoutSheet.tsx` | Seeded + custom exercises, strength/cardio/walk/yoga sessions, set tracking, templates, exercise history chart, strength habit auto-credit. |
| **Pantry, Grocery & Expenses** | `routes/inventory.ts`, `domain/inventory.ts`, `domain/expenses.ts` | `inventory_items`, `inventory_ledger_entries`, `grocery_list_items`, `food_expenses` | `pages/PantryPage.tsx` | Stock ledger (purchase/consumption/adjustment/waste), depletion estimate, low-stock/expiry alerts, grocery purchase-to-stock+expense flow, monthly budget progress. |
| **Wearables & Activity** | `routes/wearables.ts`, `domain/wearables.ts` | `wearable_imports`, `daily_activity_summaries` | `components/WearableImportSheet.tsx`, `components/ActivityTabPanel.tsx` | NoiseFit / Health Connect CSV & JSON preview + confirm import (weight, sleep, steps, HR, SpO2, active minutes) + manual daily activity entry. |
| **Notifications & Reminders** | `routes/notifications.ts`, `domain/reminders.ts`, `lib/push.ts`, `lib/scheduler.ts` | `notification_preferences`, `reminders`, `push_subscriptions`, `notification_deliveries` | `components/NotificationSettingsSection.tsx`, `lib/notifications.ts`, `sw.ts` | Web Push (VAPID), quiet hours, daily review card, Vercel cron endpoint (`/api/internal/cron/dispatch-reminders`). |
| **Insights, Analytics & Exports** | `routes/analytics.ts`, `domain/analytics.ts`, `routes/account.ts` | Reads across all user tables | `pages/InsightsPage.tsx`, `components/AnalyticsReportCharts.tsx` | Weekly & monthly modular summaries, previous-period deltas, JSON/CSV report export, full account JSON export, typed-confirmation account deletion. |
| **PWA, Offline & UI Kit** | `vercel.json` | — | `sw.ts`, `lib/offlineQueue.ts`, `components/AppShell.tsx`, `components/ui/*`, `index.css` | `vite-plugin-pwa` (`injectManifest`), IndexedDB offline queue (partially wired), light/dark CSS tokens, accessible Sheet/Dialog primitives. |

---

## 2. Findings (Ranked by Severity)

### Critical

| # | Area | Location | Finding & Impact | Recommended Fix |
| --- | --- | --- | --- | --- |
| **C1** | Meals / DB Transactions | `api/src/routes/meals.ts:540-550, 563-573` | **PostgreSQL transaction abort crash on `PUT /api/meals/:id`.** Inside `withUserDb` (`$transaction`), `tx.habitLog.create(...).catch(() => {})` swallows a unique-constraint error in JS. In PostgreSQL, any failed statement inside a transaction puts the transaction into an aborted state (`25P02`), so the subsequent `tx.meal.update` crashes with HTTP 500 whenever a matching habit log already exists. | Replace `create().catch()` with `createMany({ data: [...], skipDuplicates: true })` or check existence before insert so no Postgres statement fails inside the transaction. |
| **C2** | AI Food Picker | `web/src/components/AiFoodEstimateSheet.tsx:94` vs `api/src/routes/foods.ts:29` | **AI food-matching dropdown is always empty.** The sheet calls `fetchFoods({ limit: 150 })`, while `GET /api/foods` enforces `z.coerce.number().int().min(1).max(100)`, returning HTTP 400. The `.catch(() => ({ foods: [] }))` silently hides the failure, so users can never manually match or correct an AI-estimated item against the Dinachari food database. | Change request to `limit: 100` (or add a searchable server-backed picker) and surface load errors instead of silently returning `[]`. |
| **C3** | Offline Queue Data Loss | `web/src/lib/offlineQueue.ts:16-18, 226-229`; `WorkoutsPage.tsx:60,101`; `SupplementsPage.tsx:31,58`; `LogWorkoutSheet.tsx:161` | **Silent deletion of queued offline data + broken endpoints + incomplete wiring.** (1) `OfflineQueueEndpoint` lists `/api/health/weight`, `/api/health/sleep`, `/api/health/outdoor`, whereas actual API routes are `/api/weight`, `/api/sleep`, `/api/outdoor`. (2) `flushOfflineQueue` treats *every* `4xx` response (including `401` expired session, `403` rotated CSRF token, and `404`) as synced and permanently deletes the user's offline record. (3) `WorkoutsPage` and `SupplementsPage` read `getOfflineQueue()` (legacy sync `localStorage`) instead of `getOfflineQueueAsync()` (IndexedDB), so the pending-sync banner shows `0` even when items are queued. (4) `LogWorkoutSheet` doesn't `await` `enqueueOfflineAction`. (5) Home habits/water, Meals, and Health do not enqueue offline writes at all, despite `HomePage` claiming core logging works offline. | Fix route paths, keep items queued on `401`/`403`/`429` (prompting re-auth or refreshing CSRF token), move `400`/`422` items into a visible "needs review" failed bucket instead of deleting, switch all callers to async IndexedDB APIs, and wire offline queueing for habits, water, meals, weight, and sleep. |

### High

| # | Area | Location | Finding & Impact | Recommended Fix |
| --- | --- | --- | --- | --- |
| **H1** | AI Food Units | `api/src/routes/aiFood.ts:107` vs `api/src/domain/aiFood.ts:72` | **Basis enum mismatch breaks liquid food matching.** Prisma `Food.basis` is `"G" \| "ML"`, but `routes/aiFood.ts` casts it as `"PER_100G" \| "PER_100ML"`. `aiFood.ts` checks `food.basis === "PER_100ML"`, which is always false — so milk, curd, buttermilk, and shakes always default to `"g"` instead of `"ml"`. | Use `"G" \| "ML"` consistently in `CatalogFoodForMatching` and `domain/aiFood.ts`, and add a unit test covering liquid foods. |
| **H2** | Pantry Expiry Alerts | `api/src/routes/inventory.ts:176-184, 593-601`; `api/src/domain/inventory.ts:97-118` | **Permanent false "Expired" alerts forever.** `GET /api/inventory` and `POST /api/grocery-list/from-alerts` collect `expiryDate` from *all* historical `PURCHASE` ledger rows without deducting consumed stock (FIFO). Once an item ever had an expired past purchase, `alerts.expired` stays `true` permanently whenever `currentStock > 0`, and `from-alerts` keeps re-adding it to the grocery list. | Track stock in FIFO purchase lots (or compute remaining quantity per purchase batch against cumulative non-purchase outflows) so consumed old batches stop triggering expiry alerts. |
| **H3** | Meal → Habit Double / False Counting | `api/src/domain/meals.ts:135-157`; `api/src/routes/dashboard.ts:184-201`; `api/src/domain/habits.ts:265-298`; `api/src/domain/analytics.ts:287-315` | **Three interacting habit-counting bugs:** (1) `leafy_greens` has no food-name filter, so any `VEGETABLE` ≥ 40 g (potato, onion, carrot) suggests `leafy_greens`. (2) Dashboard sums `qty` across logs while labelling `"X of Y days"`, and `MEAL`-sourced `HabitLog` rows have `sourceRecordId = null`, so `aggregateHabitQuantitiesByDate` puts them in `bucket.manual` where they double-count with manual taps and can exceed 1 day per date. (3) Insights (`routes/analytics.ts:75`, `domain/analytics.ts:287-315`) never selects `quantity` and ignores `fruits` requiring `2` servings/day, so 1/2 fruits shows 100% done in Insights vs incomplete on Home; `dailySeries.habitsCompleted` also mixes `DAILY` and `WEEKLY` habits. | Add a leafy-greens keyword/tag check; populate `sourceRecordId = mealId` for `MEAL` habit logs and cap weekly habits to 1 counted day per `logDate` (matching Insights); select `quantity` in analytics and reuse `getDailyRequiredQuantity`; separate daily vs weekly habit metrics. |
| **H4** | Reminders & Cron Scheduler | `api/src/lib/scheduler.ts:158-266`; `vercel.json:37-42` | **Scheduler ignores `scheduledTime` and permanently blocks retries/quiet hours.** `dispatchAll` sends *every* enabled reminder for a user whenever the single 20:45 IST Vercel Hobby cron fires (so an 08:00 breakfast reminder fires at 20:45 IST). Worse, once a delivery row exists with `SKIPPED_QUIET_HOURS` or `FAILED_RETRYABLE`, `existingDeliveries.some(d => d.reminderId === reminder.id)` prevents it from ever sending or retrying later that day. | Match reminders against a due window around `scheduledTime` in the user's timezone (supporting a free external 15-min trigger like `cron-job.org`), and only skip reminders whose delivery status is `SENT` or `SKIPPED_CONDITION_MET` (allowing quiet-hour deferral and bounded retries). |
| **H5** | Push Subscriptions & SW Security | `api/src/routes/notifications.ts:196-201`; `web/src/sw.ts:79,96` | **Cross-user push upsert crash + SW open-redirect / broken query URL.** (1) `push_subscriptions.endpoint` is globally `@unique`, yet `findUnique` runs inside RLS-scoped `withUserDb(userId)`. If User B signs in on the same phone/browser after User A, User B cannot see User A's row and `upsert` crashes with Prisma `P2002`. (2) `POST /reminders` does not validate `targetRoute.startsWith("/")`, and `sw.ts` resolves `new URL(targetPath, self.location.origin)` without checking same-origin (open redirect if an absolute URL is stored) and unconditionally appends `?highlight=checklist` (producing invalid `...?tab=body?highlight=checklist` when a query already exists). | Validate `targetRoute` starts with `/` and not `//`; check `url.origin === self.location.origin` and use `url.searchParams.set("highlight", "checklist")` in `sw.ts`; scope push subscription uniqueness to `(userId, endpoint)` or cleanly handle endpoint reassignment via a tightly scoped system helper. |
| **H6** | Mobile Performance & Neon Compute | `web/src/pages/HomePage.tsx:132-151, 196, 251, 295` | **7 concurrent API requests (12+ DB transactions) on every tap.** Changing the date or tapping `+250 ml` water or toggling a habit calls `loadDashboard`, which simultaneously reloads `dashboard`, `meals`, `health/summary` (which queries *all* weight entries ever), `supplements/dashboard`, `workouts/dashboard`, `daily-review`, and `inventory` (with all ledger rows!). On a 6 GB Android phone over 4G, this causes sluggish feedback, wasted battery, and unnecessary Neon CU-hours. | Add a single lightweight `GET /api/home-summary?date=...` endpoint (one DB transaction, bounded queries, alert counts only) and apply optimistic UI state updates for water and habit taps instead of full-page reloads. |
| **H7** | Bundle Size & Dark-Mode Charts | `web/src/pages/InsightsPage.tsx:3-17`; `HealthPage.tsx:5-16`; `WorkoutsPage.tsx:3-11` | **Heavy `recharts` bundle eagerly imported on 3 pages + unstyled dark-mode tooltips.** Even `InsightsPage` (which lazy-loads `AnalyticsReportCharts`) still statically imports `BarChart`, `LineChart`, `ScatterChart` from `recharts` at the top of the file, defeating code-splitting. `HealthPage` and `WorkoutsPage` also eagerly bundle Recharts even on non-chart tabs. All Recharts `<Tooltip />` components use default bright-white backgrounds with unreadable text in dark mode. | Move all Recharts charts into lazy-loaded chart components (`React.lazy`) and create a shared themed `<ChartTooltip />` using CSS variables (`--bg-surface`, `--border-subtle`, `--text-primary`). |
| **H8** | Broken Deep Link & Hidden Sheet Errors | `web/src/pages/HealthPage.tsx:121-123`; `web/src/pages/PantryPage.tsx:412,512,581` | **Two silent UX breaks:** (1) `HealthPage` tab whitelist `["body", "sleep", "outdoor", "checkin"]` omits `"activity"`, so `/health?tab=activity` silently resets to `"body"`. (2) `PantryPage` renders validation errors (`stockError`, `groceryError`, `expError`) on the parent page *behind* the open modal `<Sheet>`, so validation failures (e.g., invalid quantity) appear to do nothing when tapping Save on a phone. | Add `"activity"` to `HealthPage` tab validation; render sheet-level form errors inside each `<Sheet>` footer/body. |
| **H9** | Uneditable Profile & Hidden Targets | `api/src/routes/profile.ts`; `web/src/pages/SettingsPage.tsx:149-151`; `OnboardingWizard.tsx:168,388-408` | **Users cannot edit profile settings or add skipped targets.** (1) There is no `PATCH /api/profile` endpoint — changing monthly budget, PG/fridge/kettle setup, diet, allergies, activity level, or timezone forces redoing the entire 6-step onboarding wizard (which also recalculates/overwrites targets). (2) `SettingsPage` hides any target where `!row`, so if a user skipped target weight/sleep or had `specialisedNeedsFlag = true`, those targets can never be added later. (3) Onboarding Step 1 asks for `displayName` and validates it, then silently drops it without sending it to `POST /api/onboarding`. | Add `PATCH /api/profile` (with optional target-recalculation preview), show an "Add target" section in Settings for unset `TARGET_META` keys, and persist `displayName` updates to `users.name`. |

### Medium

| # | Area | Location | Finding & Impact | Recommended Fix |
| --- | --- | --- | --- | --- |
| **M1** | Idempotency vs Soft-Delete | `meals.ts:302`, `health.ts:201,361,525,697`, `supplements.ts:744`, `workouts.ts:543`, `inventory.ts:818`, `wearables.ts:122-138` | **HTTP 500 on retried `clientRequestId` / `externalId` after soft-delete.** Checking `if (existing && !existing.deletedAt)` then calling `create()` violates `@@unique([userId, clientRequestId])` when a soft-deleted row holds that ID. Also `POST /api/activity` has no idempotency check and no `PUT`/`DELETE` endpoint. | Query without `deletedAt: null` when checking idempotency (return `409` or restore/return existing cleanly), and add `PUT`/`DELETE` + `clientRequestId` support to `/api/activity`. |
| **M2** | Unseeded Exercise Fallback Bug | `api/src/routes/workouts.ts:184` | **Invalid 37-char UUIDs generated for exercises #10+.** When the DB has no seeded exercises, fallback constructs `00000000-0000-4000-8000-00000000000${i + 1}`, which produces 37 characters for `i >= 9` and fails Zod `.uuid()` validation on workout save. | Use `String(i + 1).padStart(12, "0")` in the fallback UUID generator. |
| **M3** | Analytics Accuracy | `api/src/routes/analytics.ts:127-130` | **Cancelled/incomplete workouts counted & activity summaries omitted.** `GET /api/analytics/weekly|monthly` queries `workoutSession` without `status: "COMPLETED"`, inflating session counts and minutes. `DailyActivitySummary` (steps/HR/SpO2) is not included in weekly/monthly reports or exports. | Filter `status: "COMPLETED"` in workout analytics and include an optional Activity summary block when wearable/activity entries exist. |
| **M4** | Custom Food Delete Crash | `api/src/routes/foods.ts:401` | **Hard-deleting a used custom food returns HTTP 500.** `DELETE /api/foods/:id` runs a hard `delete()`, hitting a foreign-key violation if any past `MealItem` or `MealTemplateItem` references that food. | Soft-delete custom foods (`isActive: false` or `deletedAt`) so meal history stays intact while hiding the food from search. |
| **M5** | Inventory Deduction Units | `api/src/lib/inventoryDeduction.ts:12-16` | **Auto-deduction silently skips non-g/ml pantry units.** Pantry items stored in `pcs` (eggs), `kg` (oats/rice), `L` (milk), or `scoops` (whey) never deduct when logging meals because only exact `"g"`/`"ml"` matches are handled. | Support standard metric conversions (`kg` ↔ `g`, `L` ↔ `ml`) and optional unit-to-gram conversion via the linked food's `FoodServing` (e.g., `1 egg = 50 g`). |
| **M6** | Supplements Edge Cases | `api/src/domain/supplements.ts:91-97`; `SupplementSheet.tsx:361-376`; `SupplementsPage.tsx` | **Multi-dose collision + broken custom unit + missing schedule editor.** (1) One ad-hoc intake (`scheduleId: null`) marks *every* schedule for that supplement `TAKEN` that day. (2) Picking `"custom"` unit in `SupplementSheet` renders no input and silently saves `"mg"`. (3) No UI exists to add a second daily dose or edit an existing schedule. | Only match ad-hoc intakes to unscheduled entries (or the first pending schedule), render a custom-unit text input, and add schedule create/edit/delete controls. |
| **M7** | Timezone & Sleep Edge Cases | `domain/nutrition.ts:134`; `routes/health.ts:132,800`; `HealthPage.tsx:469`; `PantryPage.tsx:122`; `SupplementSheet.tsx:194`; `OnboardingWizard.tsx:164`; `wearables.ts:75,187` | **UTC vs IST (`Asia/Kolkata`) drift between 00:00 and 05:30 IST + nap/split-sleep mismatch.** Several frontend forms and `calcAge` use `new Date().toISOString().slice(0,10)` (UTC), shifting dates backward after midnight IST. `health-data/summary` uses `sleepEntry.findFirst` (ignoring naps), whereas `health-data/insights` sums durations; `HealthPage` slices 14 sleep *entries* (not 14 days), creating duplicate X-axis ticks when naps exist. Wearable CSV parser uses naive `split(",")` (breaks on quoted values), ignores workout rows, and timestamps weight at `T08:00:00Z`. | Use a shared `todayIsoInTimezone()` helper across client/server; aggregate sleep per `logDate` consistently across summary, charts, and insights; replace CSV splitting with a proper RFC-4180 quote-aware parser. |
| **M8** | Inverted Meal-Type Hours | `api/src/domain/meals.ts:330-336`; `web/src/components/LogMealSheet.tsx:54-60` | **Breakfast / Morning Snack hours are swapped.** Before 09:00 defaults to `"MORNING_SNACK"` and 09:00–11:00 defaults to `"BREAKFAST"`. For a college/PG schedule, breakfast is usually 06:30–09:30 and morning snack 09:30–11:30. | Swap to `05:00–09:30 → BREAKFAST`, `09:30–11:45 → MORNING_SNACK`, `11:45–15:30 → LUNCH`, `15:30–18:30 → EVENING_SNACK`, `18:30–23:00 → DINNER`. |
| **M9** | Unvalidated Query Dates & Edit Window | `routes/supplements.ts`, `routes/workouts.ts`, `routes/inventory.ts:780`, `routes/wearables.ts` | **Invalid date crashes & edit-window bypasses.** `GET /api/supplement-intakes` and `GET /api/workouts` don't regex-validate `from`/`to` (throwing `Invalid Date` 500s). `PUT /api/expenses/:id` checks `existing.logDate` against the 14-day window but not the new `date` field. `POST /api/wearables/import/confirm` lacks future-date rejection. Historical target queries (`GET /api/meals`, `/weight`, `/sleep`, `/analytics`) don't filter `effectiveFrom <= date`. | Validate all date query params with `YYYY-MM-DD` regex; validate target `date` on updates; reject future dates on wearable imports; filter targets by `effectiveFrom <= queryDate`. |
| **M10** | Onboarding Weight Disconnected | `api/src/routes/onboarding.ts:175` vs `api/src/routes/health.ts:122` | **Initial weight missing from Body chart.** Onboarding saves weight into `BodyMetric`, while Health → Body reads `WeightEntry`. New users see an empty weight chart immediately after entering their weight in onboarding. | Also insert an initial `WeightEntry` (and `BodyMeasurement` if waist was entered) during `POST /api/onboarding` inside the same transaction. |
| **M11** | Mobile UX Friction & Destructive Taps | `LogMealSheet.tsx`, `LogWorkoutSheet.tsx`, `PantryPage.tsx`, `MealsPage.tsx`, `HealthPage.tsx`, `SupplementsPage.tsx`, `WorkoutsPage.tsx`, `AppShell.tsx` | **High tap count & accidental-delete risk on a phone:** (1) `LogMealSheet` exits the food search after adding 1 item (4 round trips for a 4-item PG thali) and fetches template food details sequentially in a `for` loop. (2) `LogWorkoutSheet` has no button to delete an individual set. (3) `PantryPage` lacks edit UI for stock/groceries/expenses, lacks an expense date picker, initializes grocery category to invalid `"GROCERIES"` (silently saving `"OTHER"`), and caps food link dropdown at 80 items without search. (4) All delete buttons across Meals, Health, Workouts, Supplements, and Pantry delete immediately on a single tap with no confirmation or Undo. (5) `AppShell` puts 5 of 9 sections behind "More" and never highlights "More" when active on those routes. | Add multi-select food adding + parallel template food fetch; add set delete button; add Pantry edit forms + expense date + grocery category picker + searchable food link; add confirm sheets or 5-second Undo toasts for deletes; highlight "More" when active on overflow routes. |
| **M12** | Accessibility (WCAG AA) | `components/ui/Fields.tsx`, `components/ui/Overlays.tsx`, `components/AppShell.tsx` | **Missing ARIA wiring.** `TextField`/`NumberField`/`SelectField` render hint and error text without `id` + `aria-describedby` linking to the `<input>`. `Sheet` sets `aria-label` instead of `aria-labelledby` pointing to its visible heading. No "Skip to main content" link for keyboard/screen-reader users. | Wire `aria-describedby` + `aria-invalid` in `Fields.tsx`, `aria-labelledby` in `Overlays.tsx`, and add a visually hidden skip link in `AppShell.tsx`. |
| **M13** | Multi-User Polish & Env Leak | `WearableImportSheet.tsx:24`, `NotificationSettingsSection.tsx:246,260`, `AiFoodEstimateSheet.tsx:364` | **Hardcoded personal device & internal env var names in UI.** Wearable import pre-fills `"NoiseFit Force Plus"` for all users; notification and AI error copy exposes internal `.env` variable names (`VAPID_PUBLIC_KEY`, `GROQ_API_KEY`); daily review text hardcodes `"20:45"` instead of the user's configured `dailyReviewTime`. | Default device name to empty/placeholder `"e.g. NoiseFit, Mi Band, Health Connect"`; replace env var names with plain-language user messages; read `pref.dailyReviewTime`. |
| **M14** | Security & Test Coverage Gaps | `api/tests/rls.live.test.ts`; `api/src/routes/aiFood.ts`; `web/src/sw.ts` | **(1) Live RLS test misses 16 tables:** `supplement_ingredients`, `supplement_schedules`, `supplement_intakes`, `exercises`, `workout_exercises`, `workout_sets`, `workout_templates`, `workout_template_exercises`, `notification_preferences`, `push_subscriptions`, `notification_deliveries`, `inventory_ledger_entries`, `food_nutrient_values`, `food_nutrition`, `food_servings`, `meal_template_items`. **(2) AI quota TOCTOU race:** concurrent requests can exceed `AI_DAILY_USER_LIMIT`. **(3) SW caching:** hashed `/assets/*` uses network-first instead of cache-first (hurts 4G/offline load speed), and uncached `/index.html` fallback can reject. | Expand `rls.live.test.ts` to assert cross-user isolation on every single RLS-protected table; serialize or enforce AI quota inside a transaction; use cache-first for immutable hashed assets in `sw.ts` with a safe offline fallback response. |

### Low

- **Double mount fetch on Workouts (`WorkoutsPage.tsx:77,85`):** `selectedExerciseId` is in `loadAll`'s dependency array, causing `loadAll` to fire twice on initial load.
- **Unused/dead code:** `wellessesPlaceholder` in `api/src/domain/analytics.ts:588`; `{false && <Toast message="" />}` in `web/src/pages/HomePage.tsx:1010`.
- **Type drift:** `TargetKey` union in `api/src/domain/nutrition.ts` omits `"SLEEP_DURATION_MIN"`, while Prisma and the frontend include it.
- **Ignored query param:** `GET /api/meals/insights` ignores `?days=` and always hardcodes 7 days.
- **Notification actions (`sw.ts`):** Service worker shows no distinct handler for notification action buttons beyond opening the URL.
- **Local preview guard awareness:** Keep the local in-memory preview fallback strictly isolated from production (`NODE_ENV === "production"` or any configured `DATABASE_URL` must always fail closed on `assertNonBypassRlsRole`).

---

## 3. Feature & Improvement Proposals (25 Proposals)

Every proposal below avoids paid APIs or pay-as-you-go services, preserves the **React + Vite + Tailwind + Express + Prisma + Neon PostgreSQL + Vercel Hobby** stack, enforces **`user_id` + `ENABLE`/`FORCE ROW LEVEL SECURITY` + `app_user` grants + live RLS tests** for every new table, and uses **gentle, honest, non-medical language**.

---

### P01. Core Reliability, Data-Integrity & Mobile Performance Hardening
- **Problem solved:** Fixes the active bugs that break AI food matching, offline syncing, meal editing, pantry expiry alerts, habit counts, dark-mode charts, and sluggish Home taps on a 6 GB Android phone.
- **Description:** Fix all Critical & High findings (C1–C3, H1–H9) and high-impact Medium bugs (M1–M4, M10, M14): batched `GET /api/home-summary`, optimistic water/habit taps, lazy-loaded Recharts with themed tooltips, fixed offline queue with IndexedDB + 401/403 preservation, PG-safe meal update, fixed AI food picker & liquid units, FIFO pantry expiry, and full 35-table live RLS coverage.
- **Data model changes:** Optional `remainingQty` or FIFO view calculation on `inventory_ledger_entries` (no breaking schema change); `foods.isActive` (already exists or additive boolean) for safe custom-food soft-delete. No new user table required.
- **Privacy impact:** None; improves data safety by preventing silent offline data loss and closing the SW redirect edge case.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies. Reduces Neon CU-hours and Vercel serverless invocations by ~70% on Home interactions.
- **Effort:** M | **Value:** High
- **Risks:** Refactoring Home data fetching requires care to keep date switching and offline sync states consistent; cover with API + Vitest tests.

---

### P02. Editable Profile, PG Setup & Living Constraints (with Target Recalc Preview)
- **Problem solved:** Users cannot update their monthly budget, fridge/kettle availability, diet type, allergies, activity level, timezone, or display name after onboarding without redoing the entire 6-step wizard and overwriting custom targets.
- **Description:** Add `PATCH /api/profile` and a clean "Profile & Setup" section in Settings. When body/activity/goal changes, show a non-destructive preview ("Would you like to update your calculated targets?") instead of silently overwriting `USER_SET` targets. Also allow adding any unset target (e.g., Target Weight, Sleep Goal) directly in Settings.
- **Data model changes:** None (uses existing `user_profiles`, `users`, `nutrition_targets`).
- **Privacy impact:** Low — user edits their own profile within RLS. Respects `specialisedNeedsFlag` (still yes/no only, zero medical details).
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** S | **Value:** High
- **Risks:** Ensure recalculating targets never removes `specialisedNeedsFlag` suppression or overwrites manual `USER_SET` targets without explicit opt-in.

---

### P03. Monthly PG / Hostel Mess Menu Calendar & One-Tap "I Ate This"
- **Problem solved:** PG and hostel residents eat a repeating weekly/monthly mess menu (e.g., Monday breakfast idli-vada, Wednesday dinner chapati-paneer). Re-searching the same 3–4 items every single meal creates logging fatigue.
- **Description:** A repeating weekly or monthly calendar (`Mon–Sun` or `Week 1–4` cycle) where users map Breakfast/Lunch/Evening Snack/Dinner to Dinachari foods or templates. Each day on Home/Meals shows today's expected mess meal with a **one-tap "I ate this"** button, plus instant **"Edit before saving"** (swap an item, adjust portion, or mark "Skipped / Ate outside").
- **Data model changes:** New user-owned tables: `mess_menus` (`id`, `user_id`, `name`, `cycle_weeks`, `is_active`), `mess_menu_slots` (`id`, `user_id`, `menu_id`, `week_index`, `day_of_week`, `meal_type`, `notes`), `mess_menu_slot_items` (`id`, `user_id`, `slot_id`, `food_id`, `serving_id`, `quantity`). Every table gets `user_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, policies, `app_user` grants, and live RLS tests.
- **Privacy impact:** Low — strictly per-user mess schedule; no location or PG name required.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies, works offline once cached.
- **Effort:** M | **Value:** High
- **Risks:** PG menus change unexpectedly — keep editing effortless (one tap to swap a dish without changing the master menu) and never auto-log meals without user tap.

---

### P04. Rule-Based "What Should I Eat Next?" Helper
- **Problem solved:** At 6 PM or 9 PM, a student aiming to gain weight sees "32 g protein and 450 kcal left today" and doesn't know what fits their PG setup (no stove, maybe a kettle, ₹2500/month budget, paneer in fridge, eggs in stock).
- **Description:** A deterministic, zero-AI decision card on Home/Meals that reads today's remaining protein/kcal/fibre gaps, the user's `dietType`, `allergies`, `foodsAvoided`, `hasFridge`/`hasKettleOrCooking`, current pantry stock (prioritising items expiring soon!), upcoming PG menu meal (if configured), and remaining monthly food budget. Suggests 3–5 practical options (e.g., "2 boiled eggs + 200 ml milk — uses pantry stock, approx. +18 g protein, +280 kcal") with one-tap "Log this". Optional "Ask AI for a kettle combo" button reuses existing Groq quota only when tapped.
- **Data model changes:** Optional metadata columns on `foods`: `prep_type` (`NO_COOK`, `KETTLE`, `STOVE`, `READY_TO_EAT`), `approx_cost_inr_per_100` (nullable estimate) — additive only.
- **Privacy impact:** None for rule-based mode (all computed on own server from own RLS data). Optional AI tip only sends anonymized numeric gaps + diet tag + stock names, never PII.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies. Works 100% without Groq API key.
- **Effort:** M | **Value:** High
- **Risks:** Must stay gentle and non-prescriptive ("Ideas based on your remaining estimates and stock — choose what sounds good"), avoid suggesting restricted foods when `specialisedNeedsFlag = true`, and never treat unknown nutrient values as zero.

---

### P05. Barcode Scanner (Native `BarcodeDetector` + Open Food Facts) & AI Nutrition-Label Reader
- **Problem solved:** Typing nutrition labels by hand for Nandini paneer, oats, peanut butter, whey, or biscuits is slow and error-prone.
- **Description:** Two fast ways to add packaged foods in `FoodsPage` / `LogMealSheet`:
  1. **Barcode scan:** Uses Chrome for Android's built-in `BarcodeDetector` API (zero bundle cost, hardware-accelerated) with a lazy-loaded fallback (`@zxing/browser`, MIT) only on browsers lacking native support, plus manual barcode entry. Queries Open Food Facts API v2/v3 via a small backend proxy (which sends a compliant `User-Agent`, caches lookups in-memory/DB, and maps per-100 g/ml nutrients without turning missing values into 0). Always opens the editable confirmation form with *"Data from Open Food Facts (ODbL)"* attribution.
  2. **Nutrition-label photo reader:** Reuses the existing Groq Vision endpoint with a dedicated nutrition-table prompt to pre-fill per-100 g/ml kcal/protein/carbs/fat/fibre + serving size for user review before saving.
- **Data model changes:** Additive nullable `barcode` (`VARCHAR(32)`) and `source_attribution` (`TEXT`) on `foods` (with partial unique index per user `(owner_user_id, barcode)` so users can save scanned custom foods).
- **Privacy impact:** Barcode digits (non-personal product IDs) are sent to Open Food Facts via backend proxy (so user IP is not exposed to third party). Label photos are resized client-side, sent to Groq only on explicit user tap, and never stored.
- **Free-tier & dependency impact:** Zero new paid services; no card/billing.
  - **Open Food Facts:** Free public ODbL 1.0 database; no API key required for reads; requires custom `User-Agent` (`Dinachari/1.0 (...)`) and clear ODbL attribution; polite rate limit (~10–15 req/min per IP — mitigated via per-barcode caching). App works fully without OFF via manual entry or label OCR.
  - **Fallback scanner lib:** `@zxing/browser` (MIT) + `@zxing/library` (Apache-2.0), lazy-loaded *only* when `'BarcodeDetector' in window` is false (~0 KB on Android Chrome!).
- **Effort:** M | **Value:** High
- **Risks:** Indian regional products are sometimes incomplete on Open Food Facts — always show missing fields as blank (never `0`) and let the user edit or fall back to label photo OCR.

---

### P06. PG-Room Kettle & Simple Recipe Builder (with Cost per Gram of Protein)
- **Problem solved:** Users regularly make custom combos (e.g., "Kettle masala oats + 2 tbsp peanut butter + 1 scoop whey" or "Soya bhurji") and currently have to either log 5 separate items every time or guess totals as a custom food.
- **Description:** Build multi-ingredient recipes from existing Dinachari foods, specify yield/servings (e.g., 1 bowl or 2 servings), and optionally attach ingredient prices. Automatically computes approximate per-serving macros/micros (preserving unknown-nutrient flags cleanly), estimated cost per serving (₹), and **cost per 10 g of protein**. Saved recipes appear as selectable items in Meal logging and can optionally deduct underlying pantry ingredients.
- **Data model changes:** New user-owned tables: `recipes` (`id`, `user_id`, `name`, `servings_count`, `prep_type`, `notes`, `linked_food_id`, `deleted_at`), `recipe_ingredients` (`id`, `user_id`, `recipe_id`, `food_id`, `serving_id`, `quantity`, `basis_amount`). Both get `user_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, policies, `app_user` grants, and live RLS tests.
- **Privacy impact:** Low — user-private recipes under RLS.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** M | **Value:** High
- **Risks:** If an underlying custom food is edited later, decide clearly whether recipe totals recalculate live (recommended for the recipe card) while logged `MealItem` snapshots remain frozen for historical accuracy.

---

### P07. Weekly Meal Planner, Auto Grocery Generator & Price-History Tracker
- **Problem solved:** Students run out of milk, eggs, or curd mid-week and overspend on last-minute Swiggy/Zepto orders because grocery quantities aren't tied to the week's plan or past prices.
- **Description:** Plan next week's extra/PG-supplemental meals (or copy a previous week), subtract current pantry stock, and generate a categorized grocery list with estimated total ₹ based on each item's **price history** (recorded automatically whenever a grocery item or expense is logged). Adds a "Value for Money" view showing ₹ per 10 g protein across the user's bought foods (e.g., soya chunks vs eggs vs paneer vs whey) and price trend per vendor (DMart vs local kirana vs Zepto).
- **Data model changes:** New user-owned tables: `meal_plan_entries` (`id`, `user_id`, `plan_date`, `meal_type`, `food_id`, `recipe_id`, `template_id`, `quantity`, `status`) and `item_price_history` (`id`, `user_id`, `inventory_item_id`, `food_id`, `item_name`, `quantity`, `unit`, `price_inr`, `vendor`, `recorded_date`). Both get `user_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, policies, `app_user` grants, and live RLS tests.
- **Privacy impact:** Low — purely personal grocery/price logs under RLS.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** L | **Value:** High
- **Risks:** Keep planning completely optional so Dinachari never feels like homework — users can still log ad-hoc groceries and expenses directly.

---

### P08. Flexible Life Modes: Sick-Day, Exam Week, Travel & Festival / Home-Visit
- **Problem solved:** During semester exams, fever/cold, travel, or visiting home, normal calorie/workout/habit targets don't fit — seeing red/incomplete bars creates guilt and distorts long-term consistency averages.
- **Description:** One-tap "Mode" banner on Home (with optional start/end dates and gentle presets: **Sick / Rest**, **Exam Week**, **Travel**, **Home / Festival**). Modes can optionally: (a) pause or soften daily targets and reminders (e.g., focus only on hydration + sleep during Sick mode), (b) display a gentle calm badge on Home, and (c) tag those days in Weekly/Monthly Insights so users can optionally exclude rest/travel days from consistency averages without erasing their real history.
- **Data model changes:** New user-owned table `life_mode_periods` (`id`, `user_id`, `mode`, `start_date`, `end_date`, `pause_reminders`, `soften_targets`, `note`, `deleted_at`) with `user_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, policies, `app_user` grants, and live RLS tests.
- **Privacy impact:** Low — user-chosen general context labels (avoid storing medical diagnoses; keep `note` optional and user-owned).
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** S | **Value:** High
- **Risks:** Must never offer medical advice during Sick mode (show a gentle neutral note: "Rest comes first — targets are paused; consult a doctor if unwell").

---

### P09. Missed-Habit Context Tags & Gentle Weekly Reflection
- **Problem solved:** Knowing you hit "Fruits 3/7 days" isn't actionable unless you remember *why* (busy lab days, PG didn't serve fruit, forgot to buy bananas, low appetite).
- **Description:** When reviewing a day or week, allow optional one-tap neutral context tags on skipped habits (`Busy / Exams`, `Not available in PG`, `Out of stock`, `Low appetite`, `Travelling`, `Resting`) — never framed as excuses or failures. On Sunday evening (or anytime in Insights), show a **Gentle Weekly Review** card summarizing top consistent habits, recurring blockers (purely descriptive: *"Fruits were mostly skipped on Mon/Wed when tagged 'Out of stock'"*), and one tiny optional focus for next week.
- **Data model changes:** New user-owned tables: `habit_skip_contexts` (`id`, `user_id`, `habit_id`, `log_date`, `reason_tag`, `note`) and `weekly_reflections` (`id`, `user_id`, `week_start_date`, `highlight`, `blocker_note`, `next_week_focus`). Both with `user_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, policies, `app_user` grants, and live RLS tests.
- **Privacy impact:** Low — strictly private reflection text under RLS.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** S | **Value:** High
- **Risks:** Tone must stay warm and non-judgemental — zero streak-broken warnings or red failure badges.

---

### P10. Weight & Strength Milestones, Personal Records (PRs) & Rest Timer
- **Problem solved:** Gaining weight slowly (0.25–0.5 kg/week) or building beginner strength takes months; day-to-day scale noise hides real progress, and users switch to a separate clock app between workout sets.
- **Description:**
  - **Gentle milestones:** Break a long goal (e.g., 56 kg → 64 kg) into small checkpoints (every 1–2 kg) evaluated against the **7-day rolling average** (not single-day water fluctuations), plus strength milestones (e.g., first 10 push-ups, 40 kg bench).
  - **Personal Records (PRs) & Progression hints:** Automatically detect best weight / best reps / best estimated set volume per exercise and show "Last session: 3×8 @ 20 kg" right inside `LogWorkoutSheet` while logging.
  - **Built-in Rest Timer:** Lightweight 60s / 90s / 120s countdown pill inside `LogWorkoutSheet` with optional gentle vibration (`navigator.vibrate`).
- **Data model changes:** New user-owned table `milestones` (`id`, `user_id`, `kind`, `title`, `exercise_id`, `target_value`, `unit`, `achieved_at`, `deleted_at`) with `user_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, policies, `app_user` grants, and live RLS tests. PRs are computed from existing `workout_sets`.
- **Privacy impact:** Low — user-private fitness goals under RLS.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies (native `setInterval` + `navigator.vibrate`).
- **Effort:** M | **Value:** High
- **Risks:** For users with `LOSE` goal or `specialisedNeedsFlag = true`, suppress aggressive rate-of-loss milestones and keep celebration copy strictly supportive and neutral.

---

### P11. Per-Weekday Schedule Editor, Reliable Multi-Time Reminders & Push Action Buttons
- **Problem solved:** College/work schedules differ on weekdays vs weekends (e.g., 8 AM classes Mon–Fri, sleeping in on Sunday), and right now Vercel Hobby's single daily cron fires every reminder at 20:45 IST regardless of its configured time.
- **Description:**
  1. **Per-weekday routine editor:** Set wake time, meal windows, workout days, and quiet hours per weekday (or Weekday / Weekend presets) that automatically drive reminder schedules.
  2. **Time-accurate dispatch via free external cron:** Fix `scheduler.ts` to dispatch only reminders due within the current 15-minute window in each user's timezone, and document a free **`cron-job.org`** job (calls `POST /api/internal/cron/dispatch-reminders` with `Authorization: Bearer $CRON_SECRET` every 15 minutes), while keeping Vercel Hobby's daily cron as a zero-config fallback for the evening review.
  3. **Notification action buttons:** Add Android Chrome Web Push actions like `"Log +250 ml"` or `"Open checklist"` / `"Snooze 30m"` handled directly in `sw.ts`.
- **Data model changes:** New user-owned table `weekday_schedules` (`id`, `user_id`, `day_of_week`, `wake_time`, `sleep_time`, `quiet_start`, `quiet_end`, `meal_windows_json`, `is_workout_day`) + additive `snoozed_until` on `reminders`. RLS + `app_user` grants + live RLS tests.
- **Privacy impact:** `cron-job.org` only hits the URL with a bearer secret and receives a tiny aggregate `{ ok, sentCount }` JSON — zero user data leaves the server.
- **Free-tier & dependency impact:** Zero new paid services; no credit card.
  - **`cron-job.org`:** 100% free (donation-funded, no paid tier), allows up to 1-min frequency (we only need every 15 min = 96/day), 30s timeout, 64 KB response limit. *(Note: GitHub Actions `on: schedule` is NOT recommended for private repos because GitHub disables scheduled workflows on free private repos and has 15–60 min queue drift.)*
  - **Graceful degradation:** App still works without `cron-job.org` (falls back to Vercel Hobby's once-daily evening review cron + in-app daily review banner).
- **Effort:** M | **Value:** High
- **Risks:** Make sure the cron endpoint finishes well under 10s (Vercel Hobby function timeout) and 30s (`cron-job.org` timeout) by indexing `(enabled, scheduledTime)` and batching pushes concurrently.

---

### P12. PWA Home-Screen Shortcuts & Offline-First Speed Polish
- **Problem solved:** Logging a glass of water or a quick meal on Android currently requires unlocking → opening Dinachari → waiting for bundle + network → navigating to Meals → tapping "+ Log meal".
- **Description:** Add Android PWA `shortcuts` in `web/vite.config.ts` manifest (**"Log meal"** → `/meals?action=log`, **"+250 ml water"** → `/app?quickWater=250`, **"Daily check-in"** → `/health?tab=checkin`, **"Log workout"** → `/workouts?action=log`). Upgrade `sw.ts` to cache-first for immutable hashed `/assets/*` and add a clean offline-status pill with a one-tap "Sync now" button and visible failed-sync review drawer.
- **Data model changes:** None.
- **Privacy impact:** None (shortcuts are local launcher intents; no health data stored in manifest or unauthenticated cache).
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies (native `vite-plugin-pwa` manifest + Service Worker).
- **Effort:** S | **Value:** High
- **Risks:** Ensure `/app?quickWater=250` cleans the URL param immediately via `replaceState` so refreshing the page doesn't double-log water.

---

### P13. Kannada (`kn`) & Hindi (`hi`) Food Aliases, UI Labels & Voice Logging
- **Problem solved:** Many Bengaluru/Indian users think of foods in Kannada or Hindi (*bele saru*, *ragi mudde*, *mosaru*, *palya*, *dahi*, *chana*, *ande*) and find typing meal items on a small phone keyboard tedious.
- **Description:**
  1. **Multilingual search & optional UI labels:** Add Kannada and Hindi aliases to seeded Indian foods (both native script and Romanized, e.g., `ರಾಗಿ ಮುದ್ದೆ` / `ragi mudde`, `दही` / `dahi` / `ಮೊಸರು`) so searching in English, Kannada, or Hindi finds the exact food instantly, plus a lightweight toggle for localized key UI labels (`en` / `kn` / `hi`) with zero heavy i18n framework bloat.
  2. **Browser Voice Logging:** Mic button in Food Search and AI Meal Input using the browser's built-in `SpeechRecognition` / `webkitSpeechRecognition` with a language chip (`EN-IN`, `ಕನ್ನಡ`, `हिन्दी`). Transcribed text populates the search or AI estimate text box — user always reviews and confirms before saving.
- **Data model changes:** Additive `aliases` (`TEXT[]` or JSONB) column on `foods` (searchable via GIN/ILIKE) and `preferred_language` (`en` / `kn` / `hi`, default `en`) on `user_profiles`.
- **Privacy impact:** **Important disclosure required:** On Android Chrome, Web Speech API typically streams voice audio to Google's speech servers unless on-device packs are active. Show a clear one-time notice beside the mic button ("Voice input uses your browser's speech service; type instead if you prefer to stay offline") and never record audio automatically.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies (browser native Web Speech API). Gracefully hidden on browsers without `SpeechRecognition` support (e.g., Firefox); typing always works.
- **Effort:** M | **Value:** Medium-High
- **Risks:** Kannada voice accuracy varies with accent/noise; pre-filling an editable text box (rather than auto-logging) avoids wrong entries.

---

### P14. Google Fit Takeout CSV & Health Connect Importer Upgrade
- **Problem solved:** Users exporting historical data from Google Fit (Google Takeout `Daily activity metrics.csv`) or Android Health Connect exports currently hit parsing bugs (quoted CSVs fail, workout rows are dropped, weight timestamps ignore timezone, and imported steps/HR never appear in Weekly/Monthly Insights).
- **Description:** Replace the naive CSV splitter with an RFC-4180 quote-aware parser, add dedicated auto-detection presets for **Google Fit Takeout (`Daily activity metrics.csv` + `Activities/*.csv`)** and **Health Connect CSV/JSON**, support importing cardio/walking workout sessions (with deduplication against manual `WorkoutSession`s by date + start time + duration so workouts are never double-counted!), and surface steps/active minutes/resting HR in Insights.
- **Data model changes:** Additive nullable `external_id` and `import_source` columns on `workout_sessions` (with partial unique index `(user_id, external_id)` for idempotent wearable workout imports).
- **Privacy impact:** Files are parsed in-memory or client-side previewed; raw uploaded CSV/JSON files are never stored on disk or third-party storage.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies (a clean 40-line RFC-4180 CSV parser in `domain/wearables.ts` beats adding an npm package).
- **Effort:** M | **Value:** Medium-High
- **Risks:** Double-counting walks logged manually + imported from a watch — detect same-day overlapping sessions during the preview step and let the user uncheck duplicates before confirming.

---

### P15. Smart Pantry Unit Conversion & Batch/FIFO Stock Tracking
- **Problem solved:** Users buy eggs by `pcs`, milk by `L`, oats by `kg`, and whey by `scoops`, but log meals in `g` or `ml` — currently `inventoryDeduction.ts` silently skips all of those, and old expired batches haunt alerts forever.
- **Description:** Add unit conversion helpers (`kg ↔ g`, `L ↔ ml`, and `pcs`/`scoop`/`pack` via `unit_weight_in_basis` or linked `FoodServing`) so meal logging accurately deducts pantry stock across units. Track remaining quantity per purchase batch (FIFO) so once an older batch is consumed, its expiry alert clears automatically and the next batch's expiry becomes active.
- **Data model changes:** Additive nullable `unit_to_basis_factor` (`DOUBLE PRECISION`) on `inventory_items` and `remaining_quantity` (`DOUBLE PRECISION`) on `inventory_ledger_entries` (for `PURCHASE` rows).
- **Privacy impact:** None.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** M | **Value:** High
- **Risks:** Manual stock `ADJUSTMENT` entries must reconcile batch `remaining_quantity` deterministically so stock total and batch sums never drift apart; test thoroughly in `inventory-domain.test.ts`.

---

### P16. Multi-Add Food Picker & "Copy Yesterday's / Previous Meal"
- **Problem solved:** Logging a typical South Indian meal (rice + sambar + palya + curd + egg) requires opening and closing the search view 5 times; eating the same breakfast 4 days a week takes repeated taps.
- **Description:**
  1. **Multi-add search tray:** Inside `LogMealSheet`, let users tap `+` on multiple foods during a single search session (showing a live bottom counter `"3 items selected · Done"`) before adjusting quantities.
  2. **Quick copy:** Add `"Copy from yesterday"` / `"Copy recent meal"` pills at the top of `LogMealSheet` (filtered by the selected meal type, e.g., last 3 breakfasts) to clone all items in one tap. Also parallelize `fetchFoodDetail` calls when loading templates or editing meals.
- **Data model changes:** None.
- **Privacy impact:** None.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** S | **Value:** High
- **Risks:** Ensure copied meals never copy old `habitLogs` or stale dates — they create a fresh draft for the currently selected date.

---

### P17. Custom Habit Builder & Goal-Aware Default Habit Packs
- **Problem solved:** The 11 default habits (including `soya_chunks`, `chicken_or_fish`, `dairy`) fit the original author's PG diet, but friends who are vegan, vegetarian, lactose-intolerant, or focused on sleep/walking have irrelevant habits cluttering Home.
- **Description:** Allow users to create custom daily/weekly habits (name, target count, icon, optional food-category auto-credit), archive/hide irrelevant defaults, and reorder habits. During onboarding (or in Settings), offer goal/diet-aware starting packs (e.g., auto-hide `chicken_or_fish` for `VEGETARIAN`/`EGGETARIAN`, swap `dairy` for `VEGAN`).
- **Data model changes:** Additive `is_custom` (`BOOLEAN`), `sort_order` (already exists), and `archived_at` (`TIMESTAMPTZ`) on `habits` (already has `is_active`, so minimal additive migration).
- **Privacy impact:** None — user-private habits under RLS.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** S | **Value:** High
- **Risks:** Archiving a habit must preserve historical `habit_logs` so past weekly/monthly Insights remain accurate.

---

### P18. Supplement Stack Schedule Editor & Bottle Refill Countdown
- **Problem solved:** Users taking a supplement twice a day (e.g., morning + night) cannot add or edit schedules in the UI, and running out of whey/creatine/vitamin capsules unexpectedly breaks consistency.
- **Description:** Add full schedule editing inside `SupplementsPage` (add/edit/delete multiple doses per day, weekday selection, meal-timing tags like "with breakfast"), fix the custom-unit text field bug, and add an optional **bottle count / refill countdown** (e.g., "60 capsules opened → approx. 12 days left") with a one-tap "Add to grocery list" button when low.
- **Data model changes:** Additive nullable columns on `supplements`: `servings_remaining` (`DOUBLE PRECISION`), `low_stock_threshold` (`DOUBLE PRECISION`), `linked_grocery_name` (`TEXT`).
- **Privacy impact:** None — neutral user-entered tracking only; never recommends supplements or dosages.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** S | **Value:** Medium
- **Risks:** Keep supplement copy strictly neutral (no health claims, no dosage advice).

---

### P19. Printable / Shareable Dietitian & Doctor Summary Report
- **Problem solved:** Users who visit a doctor, nutritionist, or trainer often want to show a clean 30-day summary of weight trend, average protein/kcal/fibre, sleep duration, and supplement list — raw JSON/CSV exports aren't readable in a clinic.
- **Description:** A "Print / Save PDF Summary" view in `InsightsPage` powered purely by clean semantic HTML + `@media print` CSS (uses the browser's built-in Save as PDF). Shows 7-day or 30-day averages, weight trend table, top foods, supplement schedule, sleep/activity averages, missing-nutrient counts, and a prominent **"Personal self-tracked estimates — not a medical record or diagnosis"** header.
- **Data model changes:** None.
- **Privacy impact:** Generated 100% client-side in the browser; never uploaded or shared unless the user chooses to export/print the PDF themselves.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies (no server-side Puppeteer/PDF library needed).
- **Effort:** S | **Value:** Medium
- **Risks:** Verify print layout in both Light and Dark modes (`@media print` should always force light ink on white paper to save ink and ensure readability).

---

### P20. Full Account JSON Restore & Granular Data Retention Controls
- **Problem solved:** `SettingsPage` lets users export all their data as JSON, but there is no way to restore a backup (e.g., after switching accounts or testing) or purge old AI usage logs / wearable import histories without deleting the whole account.
- **Description:** Add a schema-validated **"Import Dinachari Backup (JSON)"** flow (preview counts before merging, idempotent by `clientRequestId`/natural keys, strictly scoped to the signed-in user's RLS session) plus optional cleanup actions ("Clear wearable import history", "Clear old notification logs").
- **Data model changes:** None.
- **Privacy impact:** High positive privacy value — true data portability and user control. Validate file size (≤ 5 MB) and Zod schema strictly to prevent payload abuse.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** M | **Value:** Medium
- **Risks:** Re-importing IDs across tables with foreign keys requires remapping UUIDs cleanly inside a transaction and enforcing size/rate limits to stay inside Vercel Hobby's 10s execution budget.

---

### P21. Body Measurement Trends & Gentle Progress Comparison
- **Problem solved:** `HealthPage` lets users log waist, chest, arm, and thigh tape measurements, but only shows a text list — for someone gaining weight/muscle, seeing waist stay steady while arms/chest grow is far more reassuring than scale weight alone.
- **Description:** Add a lazy-loaded, optional measurement trend chart (toggle between Waist, Chest, Arm, Thigh) paired with a simple "First logged vs Latest" summary card. Keep it strictly optional, neutral, and non-judgemental (no "ideal ratio" or body-shaming labels).
- **Data model changes:** None (reads existing `body_measurements`).
- **Privacy impact:** None.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies (reuses lazy-loaded Recharts).
- **Effort:** S | **Value:** Medium
- **Risks:** Hide by default until ≥ 2 entries exist so new users aren't pushed to take body measurements.

---

### P22. Custom Hydration Bottle Presets & Quick Context Notes
- **Problem solved:** Quick-add buttons are hardcoded to `+250 ml` and `+500 ml`, while most students carry a 750 ml or 1000 ml bottle to college/gym and want one tap per refill.
- **Description:** Let users customize their 3 quick-add hydration presets in Settings or via a small gear icon next to the water card (e.g., `250 ml glass`, `750 ml college bottle`, `1000 ml hostel bottle`), plus an optional lightweight "-250 ml / undo last" button right on the Home water card.
- **Data model changes:** Additive `water_presets_ml` (`INT[]`, default `{250, 500, 750}`) on `user_profiles`.
- **Privacy impact:** None.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** S | **Value:** Medium
- **Risks:** Minimal; keep sensible bounds (`50–2000 ml` per preset).

---

### P23. Food Library Upgrades: Favorites, Recent Foods & "PG / No-Cook" Filter
- **Problem solved:** Searching a growing food library (70+ seeded foods + custom foods + scanned foods) every day means scrolling past raw ingredients when you just want your 12 go-to staples.
- **Description:** Add **Star / Favorite** toggling on foods, surface **"Recent & Favorites"** tabs at the top of `LogMealSheet` and `FoodsPage`, add a **"PG / No-Cook / Kettle"** filter chip, and allow safe soft-deleting/restoring of custom foods (fixing M4).
- **Data model changes:** New user-owned table `user_favorite_foods` (`id`, `user_id`, `food_id`, `created_at`) with `user_id`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, policies, `app_user` grants, and live RLS tests + additive `is_active` / `prep_type` on `foods`.
- **Privacy impact:** None.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** S | **Value:** High
- **Risks:** None; small index on `(user_id, food_id)` keeps lookups instant.

---

### P24. Undoable Deletes, Pantry Edit Forms & Mobile Ergonomics / WCAG AA Polish
- **Problem solved:** One stray thumb tap on a trash icon permanently deletes a meal, workout, weight entry, or expense; Pantry items and expenses can't be edited after saving; and form errors lack `aria-describedby` screen-reader bindings.
- **Description:**
  - Add confirmation sheets (or 5-second Undo toasts for reversible soft-deletes) on all destructive deletes across Meals, Health, Workouts, Supplements, Pantry, and Foods.
  - Wire Pantry's existing backend `PUT` routes into clean Edit sheets for inventory items, grocery items, and expenses (plus expense date picker and grocery category picker).
  - Fix WCAG AA gaps (`aria-describedby`/`aria-invalid` in `Fields.tsx`, `aria-labelledby` in `Overlays.tsx`, "Skip to content" link, active indicator on "More" nav button).
- **Data model changes:** None.
- **Privacy impact:** None.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** S | **Value:** High
- **Risks:** Ensure Undo toasts trigger the delete on timeout *or* perform a clean soft-delete + `PATCH /restore` so closing the app mid-toast never leaves UI and DB out of sync.

---

### P25. Routine-to-Protein & Sleep Pattern Explorer (Descriptive, Non-Medical)
- **Problem solved:** Insights currently shows separate cards, but users often wonder practical everyday questions like: *"Do I hit my protein target more often on days I eat breakfast?"* or *"How does my monthly food spend compare on weeks I log PG meals vs outside food?"*
- **Description:** Add 2–3 purely descriptive, rule-based pattern cards in `InsightsPage` (only displayed when ≥ 14 logged days exist to avoid noisy stats): (1) Breakfast-logged days vs average daily protein, (2) Workout days vs hydration/energy check-in average, (3) Outside-food spend share vs total monthly spend. Always labelled *"Personal patterns from your logs — not causes or medical advice."*
- **Data model changes:** None (computed in `api/src/domain/analytics.ts` from existing tables).
- **Privacy impact:** None.
- **Free-tier & dependency impact:** Zero new paid services; zero new dependencies.
- **Effort:** S | **Value:** Medium
- **Risks:** Strictly guard against small-sample misleading statements (require ≥ 7 days in each comparison group) and avoid any causal or clinical wording.

---

## 4. Recommended Roadmap (5 Batches)

### Batch 1 — Build First: Reliability, Data Integrity, RLS & Mobile Speed
- **Includes:** **P01** (all Critical/High bug fixes C1–C3, H1–H9, M1–M4, M10, M14), **P02** (Editable Profile & Settings targets), **P24** (Undo/confirm deletes, Pantry edit forms, WCAG AA accessibility).
- **Why build this first:** Dinachari is not deployed yet — fixing the PostgreSQL transaction crash (`PUT /api/meals/:id`), the broken AI food picker (`limit: 150`), silent offline data deletion, permanent pantry expiry false alarms, habit double-counting, eager Recharts bundles, 7-request Home waterfall, and the 16 untested RLS tables **before** adding new features makes the foundation rock-solid for real daily use on a 6 GB Android phone and guarantees multi-user safety from day one of deployment.

### Batch 2 — Everyday PG & Student Nutrition Superpowers (Highest Daily Usefulness)
- **Includes:** **P03** (Monthly PG / Mess Menu Calendar & One-Tap "I Ate This"), **P16** (Multi-Add Food Picker & Copy Yesterday's Meal), **P23** (Favorites, Recents & PG/No-Cook Filter), **P04** (Rule-Based "What Should I Eat Next?" Helper).
- **Why second:** Cuts daily meal-logging effort from ~60 seconds to ~10 seconds for a PG resident, and turns Dinachari from a passive tracker into an actionable daily food assistant that works 100% offline/without paid APIs.

### Batch 3 — Packaged Foods, Recipes, Smart Pantry & Budget Value
- **Includes:** **P05** (Barcode Scanner via `BarcodeDetector` + Open Food Facts + AI Nutrition-Label Reader), **P06** (PG-Room Kettle & Recipe Builder), **P15** (Smart Pantry Unit Conversion & FIFO Batches), **P07** (Weekly Meal Planner, Auto Grocery Generator & Price-History / ₹-per-protein Tracker).
- **Why third:** Connects food logging, recipes, pantry stock, and the monthly ₹ budget into one seamless loop — solving the exact pain of PG grocery waste and getting the best protein per rupee.

### Batch 4 — Gentle Consistency, Flexible Life Modes & Fitness Progression
- **Includes:** **P08** (Sick-Day, Exam, Travel & Festival Modes), **P09** (Missed-Habit Context Tags & Gentle Weekly Reflection), **P10** (Weight/Strength Milestones, PRs & Rest Timer), **P17** (Custom Habits & Goal-Aware Habit Packs), **P18** (Supplement Multi-Dose Schedule Editor & Refill Countdown), **P22** (Custom Water Bottle Presets).
- **Why fourth:** Makes Dinachari sustainable over months (not just 2 weeks) without guilt or streak anxiety, and makes it genuinely welcoming for friends with different diets and goals.

### Batch 5 — Reliable Reminders, PWA Shortcuts, Languages, Wearables & Exports
- **Includes:** **P11** (Per-Weekday Schedule Editor, Time-Accurate Reminders via `cron-job.org` & Push Action Buttons), **P12** (PWA Home-Screen Shortcuts & Cache-First SW Polish), **P13** (Kannada & Hindi Food Aliases, UI Labels & Voice Logging), **P14** (Google Fit Takeout & Health Connect Importer Upgrade), **P19** (Printable Dietitian/Doctor Summary), **P20** (JSON Backup Restore), **P21** (Body Measurement Trends), **P25** (Descriptive Pattern Explorer).
- **Why fifth:** Layers on high-leverage convenience (home-screen shortcuts, accurate weekday reminders, Kannada/Hindi voice, rich wearable imports, and printable reports) once the core nutrition, pantry, and habit workflows are battle-tested.

---

*Next step: Review the findings and batches above and tell me which batch(es) or specific proposals you want built first in Stage 2.*
