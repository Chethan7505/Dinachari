# Android Health Connect PoC Guide (NoiseFit → Dinachari)

A browser PWA cannot directly read native Android Health Connect APIs. Dinachari bridges this at zero cost using:
1. **Manual JSON/CSV Import** (`Health → Activity → Import Wearable Data`), and/or
2. **A lightweight Android Health Connect companion/bridge** posting normalized JSON to Dinachari's `POST /api/wearables/import/preview` and `POST /api/wearables/import/confirm`.

## 1. Verify NoiseFit → Health Connect Sync on Android 13 (Realme Narzo 30 5G)

1. Install **Google Health Connect** from the Google Play Store (required on Android 13; built into Android 14+).
2. Open **NoiseFit** → **Profile / Settings** → **Connected Apps** → **Health Connect** and enable sync.
3. Open **Health Connect** → **App permissions** → **NoiseFit** → **Data and access** and verify which data types NoiseFit actually writes on your watch (typically **Steps**, **Distance**, **Active Calories**, **Heart Rate**, **Sleep**, and **Exercise/Workouts**; **SpO2** and **Weight** may not be written by all NoiseFit watches).

## 2. Export / Bridge Payload Format

Dinachari accepts normalized JSON (`POST /api/wearables/import/preview` & `/confirm` with cookie auth + `X-CSRF-Token`) or CSV (`date,steps,distance_meters,resting_hr,spo2,weight_kg`):

```json
{
  "provider": "HEALTH_CONNECT",
  "deviceName": "NoiseFit Force Plus",
  "activitySummaries": [
    {
      "externalId": "hc-2026-11-27",
      "date": "2026-11-27",
      "steps": 8420,
      "distanceMeters": 5890,
      "activeCaloriesKcal": 310,
      "restingHeartRateBpm": 61,
      "spo2Pct": 98
    }
  ],
  "sleepSessions": [
    {
      "sleepStart": "2026-11-26T18:00:00.000Z",
      "wakeAt": "2026-11-27T01:30:00.000Z",
      "deviceScore": 82
    }
  ],
  "weightEntries": [],
  "workoutSessions": []
}
```

## 3. Deduplication & Manual Record Protection

- Every imported record is tagged `source = WEARABLE` with a deterministic `externalId` (or caller-supplied `externalId`).
- Re-importing the same file/window skips existing `(userId, source, externalId)` rows (`duplicates`).
- If an active `MANUAL` record already exists for the same date (activity/weight), overlapping time window (sleep), or `(date, category)` (workout), the wearable record is skipped (`manualConflicts`) and never overwrites your manual entry.
