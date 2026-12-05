# Dinachari (working title): Master Spec

Read this file at the start of every task. It is the single source of truth. If a prompt conflicts with it, stop and ask.

## 1. What we are building
A zero-cost, multi-user, mobile-first PWA for personal nutrition, health, fitness, food inventory and expense tracking. First user: a 21-year-old MCA student living in a PG in Bengaluru (fixed PG meals, ~12 hours a day at college). Friends will sign in later. Each user has a fully independent profile; all users share one food database.

Goal: make a healthy routine easier, more consistent and cheaper. It is NOT a calorie-counting app and NOT a medical tool.

## 2. Non-negotiables
1. **Open-source and no paid services.** No paid services, no credit card, no pay-as-you-go. Before adding any dependency or service, state: why it is needed, the free alternative, its limits, whether it needs billing details, and whether the app works without it. If a free quota runs out, the feature degrades to manual entry.
2. **Secrets live only in server environment variables.** Never in frontend code, the repo, logs or error messages. `.env.example` has placeholders only.
3. **Estimates are not facts.** AI, wearable and calculated values are labelled with their source and marked approximate. AI output never completes a target or creates a record until the user confirms it.
4. **No medical advice.** No diagnosis, no supplement recommendations. Targets are configurable tracking goals, not prescriptions. Calculated, standard-reference, AI-suggested and user-set values are shown as different kinds of value.
5. **User isolation.** Every user-owned table has `user_id`. Every query is scoped by the authenticated user. Postgres Row Level Security is a second layer. Tests prove user A cannot read or write user B's data.
6. **Works offline-ish and without AI or wearables.** Core logging never depends on an external API.
7. **Privacy.** Meal photos are deleted right after analysis unless the user opts in to retention. Provide data export and account deletion.

## 3. Stack (change only with a written reason in docs/DECISIONS.md)
| Layer | Choice |
|---|---|
| Web | React + TypeScript + Vite + Tailwind + Recharts, installable PWA (vite-plugin-pwa) |
| API | Node + Express + TypeScript, Zod validation on every boundary |
| DB | PostgreSQL on Neon Free via Prisma, with migrations and seed data |
| Auth | Google OIDC through the backend (scopes: openid, email, profile only), httpOnly cookie session |
| Hosting | Vercel Hobby (personal, non-commercial). Keep the API portable so it can move hosts |
| AI | Groq behind a provider interface. Model ID from config and Groq's models endpoint, never hardcoded. Server side only |
| Push | Web Push (VAPID) from the server. Scheduler trigger is swappable (see Phase 5) |
| Offline | IndexedDB queue with client-generated idempotency keys |

Known free-tier facts (re-verify before relying on them): Neon Free has hard limits and does not bill overages; Vercel Hobby cron runs at most once per day and is non-commercial only; Groq free keys are shared across all users, so AI needs per-user daily caps.

## 4. Data rules
- IDs are UUIDs. Timestamps are `timestamptz` in UTC. Each user has a timezone (default Asia/Kolkata). Daily records carry a local `log_date`.
- Every record that can come from several origins has `source` (MANUAL, AI_CONFIRMED, WEARABLE, SYSTEM) and, for imports, `external_id` with a unique constraint on (user_id, source, external_id) to prevent duplicates. Imports never overwrite MANUAL data.
- Targets are versioned with `effective_from`; history is preserved when a target changes.
- Inventory is an append-only ledger (purchase, consumption, adjustment). Stock is derived from it. Each consumption links to the meal or consumption record that caused it, with a unique constraint so one event can never deduct twice.
- Logs are editable with corrections kept auditable. Prefer soft delete.
- `Food` and `FoodNutrition` are shared. Custom foods have `owner_user_id`. Nutrition values are per 100 g or 100 ml with explicit serving conversions and a `reference` field naming where the values came from.

## 5. Domain notes
- Default daily checklist (configurable per user): protein, dairy, fruits, vegetables, pulses, healthy fats, hydration. Weekly targets: leafy greens, soya, chicken or fish, strength sessions, weight recordings.
- Meal records carry **satisfaction (1-5)** and **fullness (1-5)** as separate scores, plus optional appetite. Nutritional quality is separate from both.
- BMI for ages 20+ only (younger users get a limitation note). BMR via Mifflin-St Jeor. TDEE via activity multiplier. All shown as estimates. No single blended "health score"; show metrics individually.
- Food safety: never suggest routine raw sprouts; promote cooked sprouts and pulses.

## 6. Phases
1A Foundation: repo, DB, Google login, deploy.
1B Onboarding wizard and calculated targets.
1C Dashboard with daily and weekly checklist, progress bar, charts.
2 Meals (satisfaction and fullness), nutrition database, water, food alternatives.
3 Weight, sleep (manual first), sunlight, supplements, workouts.
4 Notifications and reminder scheduler (pulled forward: this is a core need).
5 Inventory ledger, grocery list, expenses, predictive depletion.
6 Weekly and monthly reports.
7 Groq text and photo food logging with confirmation.
8 Wearable import (only after a Health Connect proof of concept).
9 Offline polish, security review, testing, deployment hardening.

## 7. Coding rules
- TypeScript strict. Zod at every API boundary. One consistent error response shape.
- Migrations and seed data for every schema change. Vitest tests for calculations and for authorization.
- Small files, clear names, no unrelated refactors. Conventional commits.
- Mobile first for a 2021 mid-range Android phone (6 GB RAM): small bundles, lazy-load charts, no heavy libraries.
- I am a learner. Explain each important decision briefly in docs/DECISIONS.md and in your final report.

## 8. How to work
- Do only the current prompt's scope. List the files you plan to touch before editing.
- Edit in place. Do not rewrite whole files or re-read the whole repo needlessly (my AI quota is limited).
- Finish with: what changed, how to run it, how to test it, known gaps, and the suggested next prompt.
- Never ask me to paste secrets into chat. Tell me which environment variable to set and where.
- When all checks pass, commit with a clear message and push to `origin main`. Never stage `.env` files or any secret. If a push fails, tell me instead of forcing it.

## 9. UI copy rules
- Never show placeholder, status or developer text to the user: no "coming soon", "Phase 1C", "TODO", "next", or build notes. If a feature does not exist yet, simply do not show it.
- Empty states describe what the user can do now ("Log your first meal"), never what will be built later.

When all checks pass, commit with a clear message and push to origin main. Never stage .env files or any secret. If a push fails, tell me instead of forcing it.