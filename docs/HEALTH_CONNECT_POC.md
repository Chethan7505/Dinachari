# Android Health Connect & Live Watch Auto-Sync Guide (NoiseFit → Dinachari)

## Why Direct Cloud Sync from Google Fit / Health Connect / NoiseFit Is Restricted

- **Google Fit REST API** closed new developer sign-ups in May 2024 and is being shut down by Google.
- **Android Health Connect** is strictly **on-device** by design — Google provides no cloud REST API and web browsers / PWAs cannot read Health Connect directly.
- **NoiseFit** does not offer a free public consumer cloud API.

## How Dinachari Syncs Automatically at ₹0 Forever

Dinachari supports **two free ways** to sync your watch data:

1. **Live Auto-Sync Endpoint (`POST /api/wearables/live-sync`)** — Automated background sync via a personal SHA-256 hashed Bearer sync token (`Health → Activity → Live Auto-Sync`). No manual JSON/CSV downloads needed once configured on your Android phone.
2. **Manual JSON/CSV Import** (`Health → Activity → Import JSON/CSV`) — One-off imports whenever you want.

---

## Step 1: Connect NoiseFit → Android Health Connect

1. Install **Google Health Connect** from the Google Play Store (required on Android 13; built into Android 14+).
2. Open **NoiseFit** → **Profile / Settings** → **Connected Apps** → **Health Connect** and enable sync.
3. Open **Health Connect** → **App permissions** → **NoiseFit** → **Data and access** and verify which data types NoiseFit writes on your watch (typically **Steps**, **Distance**, **Active Calories**, **Heart Rate**, **Sleep**, and **Workouts**).

---

## Step 2: Generate a Personal Live Sync Token in Dinachari

1. Open **Health → Activity → Live Auto-Sync** in Dinachari.
2. Enter a connection label (e.g. `NoiseFit + Health Connect`) and click **Generate sync token**.
3. Copy the token (`dnc_live_...`) immediately — Dinachari stores only a SHA-256 hash and shows the raw token once. You can revoke it anytime with one tap.
4. Tap **Send test live sync** inside the sheet to verify end-to-end ingestion right away.

---

## Step 3: Automate Background Sync on Android (₹0)

Point any free on-device Android Health Connect sync bridge or HTTP automation app (such as **Health Connect sync bridges**, **MacroDroid**, **Tasker**, or **HTTP Shortcuts**) to:

- **Method & URL:** `POST https://<your-dinachari-url>/api/wearables/live-sync`
- **Headers:**
  - `Authorization: Bearer <your-dnc_live-token>`
  - `Content-Type: application/json`
- **Body:**

```json
{
  "provider": "HEALTH_CONNECT",
  "deviceName": "NoiseFit Force Plus",
  "activitySummaries": [
    {
      "externalId": "hc-2026-12-04",
      "logDate": "2026-12-04",
      "steps": 8420,
      "distanceMeters": 5890,
      "activeCaloriesKcal": 310,
      "restingHeartRateBpm": 61,
      "spo2Pct": 98
    }
  ],
  "sleepSessions": [
    {
      "sleepStart": "2026-12-03T18:00:00.000Z",
      "wakeAt": "2026-12-04T01:30:00.000Z",
      "deviceScore": 82
    }
  ],
  "weightEntries": [],
  "workoutSessions": []
}
```

---

## Deduplication, Security & Manual Record Protection

- **Token Security:** Raw sync tokens are never stored in PostgreSQL; lookup uses a strict `app.current_sync_token_hash` RLS policy + timing-safe hash check, and all writes run inside `withUserDb(userId)`.
- **Deduplication:** Re-sending the same date/window skips existing `(userId, source, externalId)` rows (`duplicates`).
- **Manual Priority:** Active `MANUAL` entries for the same date/window are never overwritten (`manualConflicts`).
