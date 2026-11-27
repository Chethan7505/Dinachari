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

## 2. Dependencies Added (All Free / Open-Source, Rs 0)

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
- `tailwindcss`, `@tailwindcss/vite` (MIT, free): Utility-first CSS with minimal production CSS output.
- `vite`, `vite-plugin-pwa`, `typescript`, `vitest` (MIT, free, dev-only): Fast bundling, web app manifest, and minimal service worker (`navigateFallbackDenylist` excludes `/api/` so OAuth redirects are never intercepted).
