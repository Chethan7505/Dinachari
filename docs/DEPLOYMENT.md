# Dinachari Deployment Guide (Vercel Hobby + Neon Free, ₹0)

## 1. Neon PostgreSQL Setup (Free Tier)

1. Create a Neon project and copy the **owner** connection string (`DIRECT_URL`).
2. Run all Prisma migrations and seed the shared foods & exercises:
   ```powershell
   $env:DIRECT_URL="postgresql://OWNER:PASS@ep-...neon.tech/neondb?sslmode=require"
   npm run db:migrate --workspace=api
   npm run db:seed --workspace=api
   ```
3. In the **Neon SQL Editor**, set a strong password for the restricted `app_user` role (created by migration 1):
   ```sql
   ALTER ROLE app_user WITH PASSWORD 'your-strong-random-password';
   ```
4. Build your **pooled** runtime `DATABASE_URL` using `app_user` and the `-pooler` hostname:
   ```text
   DATABASE_URL="postgresql://app_user:YOUR_PASSWORD@ep-...-pooler.region.aws.neon.tech/neondb?sslmode=require"
   ```

## 2. Google Cloud OAuth 2.0 Setup

1. Open **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client IDs** (Web application).
2. Add **Authorized JavaScript origins**:
   - `https://<your-app>.vercel.app`
3. Add **Authorized redirect URIs**:
   - `https://<your-app>.vercel.app/api/auth/google/callback`

## 3. Vercel Hobby Environment Variables

Import the GitHub repo in Vercel (root directory `.`, `vercel.json` handles `/api/*` + SPA fallback + `sw.js` `no-cache` headers) and configure:

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | Yes | Pooled Neon URL with `app_user` |
| `DIRECT_URL` | Yes (migrate/seed) | Owner Neon URL |
| `APP_URL` | Yes | `https://<your-app>.vercel.app` (no trailing slash) |
| `GOOGLE_CLIENT_ID` | Yes | Google OAuth Web Client ID |
| `GOOGLE_CLIENT_SECRET` | Yes | Google OAuth Web Client Secret |
| `SESSION_SECRET` | Yes | 32+ random characters |
| `VAPID_PUBLIC_KEY` | Optional | Generated via `npx web-push generate-vapid-keys` |
| `VAPID_PRIVATE_KEY` | Optional | Generated via `npx web-push generate-vapid-keys` |
| `VAPID_SUBJECT` | Optional | `mailto:you@example.com` |
| `CRON_SECRET` | Optional | 16+ random chars for `/api/internal/cron/dispatch-reminders` |
| `GROQ_API_KEY` | Optional | Free Groq API key for AI food estimation |
| `GROQ_TEXT_MODEL` | Optional | Leave blank to auto-discover from `/models` |
| `GROQ_VISION_MODEL` | Optional | Leave blank to auto-discover from `/models` |
| `AI_DAILY_USER_LIMIT` | Optional | Default `10` |

## 4. Post-Deploy Smoke Check & Android 13 PWA Verification

1. Check `GET https://<your-app>.vercel.app/api/health` → expect `{"ok":true,"status":"ok","db":"connected",...}`.
2. Open `https://<your-app>.vercel.app` in **Chrome on Android 13** → sign in with Google → tap **Install app** / **Add to Home screen**.
3. Open **Settings → Notifications** → tap **Enable notifications** → test **Send test notification** (if VAPID keys are set).
4. Toggle **Airplane mode**, log water/habit/workout, confirm the `"Offline — changes will sync when reconnected"` banner appears, then reconnect and verify automatic sync.
