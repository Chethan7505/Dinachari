/**
 * Pure domain logic for Phase 8 Wearable Integration (Health Connect / NoiseFit / CSV / JSON).
 * Zero database access. Never overwrites MANUAL records.
 */

import crypto from "node:crypto";
import { z } from "zod";
import { DEFAULT_TIMEZONE, getLocalDateString, isValidIsoDateString } from "./habits.js";

export const WEARABLE_PROVIDERS = [
  "HEALTH_CONNECT",
  "NOISEFIT_EXPORT",
  "GENERIC_JSON",
  "GENERIC_CSV",
] as const;

export type WearableProviderType = (typeof WEARABLE_PROVIDERS)[number];

const WORKOUT_CATEGORIES = [
  "STRENGTH",
  "CARDIO",
  "WALKING",
  "RUNNING",
  "CYCLING",
  "MOBILITY",
  "SPORTS",
  "OTHER",
] as const;

export type WearableWorkoutCategory = (typeof WORKOUT_CATEGORIES)[number];

const activityInputSchema = z.preprocess(
  (raw) => {
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      const obj = raw as Record<string, unknown>;
      if (obj["date"] === undefined && typeof obj["logDate"] === "string") {
        return { ...obj, date: obj["logDate"] };
      }
    }
    return raw;
  },
  z
    .object({
      externalId: z.string().trim().min(1).max(160).optional(),
      date: z.string().trim().refine(isValidIsoDateString, "date must be YYYY-MM-DD"),
      steps: z.coerce.number().int().min(0).max(200000).nullable().optional(),
      distanceMeters: z.coerce.number().min(0).max(500000).nullable().optional(),
      activeCaloriesKcal: z.coerce.number().min(0).max(20000).nullable().optional(),
      restingHeartRateBpm: z.coerce.number().int().min(25).max(240).nullable().optional(),
      avgHeartRateBpm: z.coerce.number().int().min(25).max(240).nullable().optional(),
      spo2Pct: z.coerce.number().min(50).max(100).nullable().optional(),
      notes: z.string().trim().max(300).nullable().optional(),
    })
    .refine(
      (a) =>
        a.steps != null ||
        a.distanceMeters != null ||
        a.activeCaloriesKcal != null ||
        a.restingHeartRateBpm != null ||
        a.avgHeartRateBpm != null ||
        a.spo2Pct != null,
      "Activity summary must contain at least one metric"
    )
);

const sleepInputSchema = z
  .object({
    externalId: z.string().trim().min(1).max(160).optional(),
    sleepStart: z.string().datetime({ offset: true }),
    wakeAt: z.string().datetime({ offset: true }),
    deviceScore: z.coerce.number().int().min(0).max(100).nullable().optional(),
    stagesJson: z.record(z.unknown()).nullable().optional(),
    notes: z.string().trim().max(300).nullable().optional(),
  })
  .refine(
    (s) => new Date(s.wakeAt).getTime() > new Date(s.sleepStart).getTime(),
    "wakeAt must be after sleepStart"
  );

const weightInputSchema = z.object({
  externalId: z.string().trim().min(1).max(160).optional(),
  measuredAt: z.string().datetime({ offset: true }),
  weightKg: z.coerce.number().min(20).max(350),
  notes: z.string().trim().max(300).nullable().optional(),
});

const workoutInputSchema = z.object({
  externalId: z.string().trim().min(1).max(160).optional(),
  category: z.enum(WORKOUT_CATEGORIES).default("OTHER"),
  title: z.string().trim().max(120).nullable().optional(),
  startedAt: z.string().datetime({ offset: true }),
  endedAt: z.string().datetime({ offset: true }).nullable().optional(),
  durationMinutes: z.coerce.number().int().min(1).max(1440).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

export const wearableJsonPayloadSchema = z.object({
  provider: z.enum(WEARABLE_PROVIDERS).default("GENERIC_JSON"),
  deviceName: z.string().trim().max(100).nullable().optional(),
  activitySummaries: z.array(activityInputSchema).max(365).default([]),
  sleepSessions: z.array(sleepInputSchema).max(365).default([]),
  weightEntries: z.array(weightInputSchema).max(365).default([]),
  workoutSessions: z.array(workoutInputSchema).max(365).default([]),
});

export type WearableJsonPayload = z.infer<typeof wearableJsonPayloadSchema>;

export function buildDeterministicExternalId(
  provider: WearableProviderType,
  recordType: "activity" | "sleep" | "weight" | "workout",
  uniqueKey: string
): string {
  const hash = crypto
    .createHash("sha256")
    .update(`${provider}:${recordType}:${uniqueKey}`)
    .digest("hex")
    .slice(0, 24);
  return `${provider.toLowerCase()}:${recordType}:${hash}`;
}

export interface NormalizedActivityRecord {
  externalId: string;
  logDate: string;
  steps: number | null;
  distanceMeters: number | null;
  activeCaloriesKcal: number | null;
  restingHeartRateBpm: number | null;
  avgHeartRateBpm: number | null;
  spo2Pct: number | null;
  deviceName: string | null;
  notes: string | null;
}

export interface NormalizedSleepRecord {
  externalId: string;
  logDate: string;
  sleepStart: Date;
  wakeAt: Date;
  durationMinutes: number;
  deviceScore: number | null;
  stagesJson: Record<string, unknown> | null;
  notes: string | null;
}

export interface NormalizedWeightRecord {
  externalId: string;
  logDate: string;
  measuredAt: Date;
  weightKg: number;
  notes: string | null;
}

export interface NormalizedWorkoutRecord {
  externalId: string;
  logDate: string;
  category: WearableWorkoutCategory;
  title: string | null;
  startedAt: Date;
  endedAt: Date | null;
  durationMinutes: number | null;
  notes: string | null;
}

export interface NormalizedWearableBatch {
  provider: WearableProviderType;
  deviceName: string | null;
  activitySummaries: NormalizedActivityRecord[];
  sleepSessions: NormalizedSleepRecord[];
  weightEntries: NormalizedWeightRecord[];
  workoutSessions: NormalizedWorkoutRecord[];
  totalReceived: number;
}

export function normalizeWearableJson(
  raw: unknown,
  timezone = DEFAULT_TIMEZONE
): NormalizedWearableBatch {
  const parsed = wearableJsonPayloadSchema.parse(raw);
  const deviceName = parsed.deviceName?.trim() || null;

  const activitySummaries: NormalizedActivityRecord[] = parsed.activitySummaries.map((a) => ({
    externalId:
      a.externalId?.trim() ||
      buildDeterministicExternalId(parsed.provider, "activity", a.date),
    logDate: a.date,
    steps: a.steps ?? null,
    distanceMeters: a.distanceMeters ?? null,
    activeCaloriesKcal: a.activeCaloriesKcal ?? null,
    restingHeartRateBpm: a.restingHeartRateBpm ?? null,
    avgHeartRateBpm: a.avgHeartRateBpm ?? null,
    spo2Pct: a.spo2Pct ?? null,
    deviceName,
    notes: a.notes ?? null,
  }));

  const sleepSessions: NormalizedSleepRecord[] = parsed.sleepSessions.map((s) => {
    const start = new Date(s.sleepStart);
    const wake = new Date(s.wakeAt);
    const durationMinutes = Math.max(
      1,
      Math.round((wake.getTime() - start.getTime()) / 60000)
    );
    const logDate = getLocalDateString(wake, timezone);
    return {
      externalId:
        s.externalId?.trim() ||
        buildDeterministicExternalId(
          parsed.provider,
          "sleep",
          `${start.toISOString()}..${wake.toISOString()}`
        ),
      logDate,
      sleepStart: start,
      wakeAt: wake,
      durationMinutes,
      deviceScore: s.deviceScore ?? null,
      stagesJson: s.stagesJson ?? null,
      notes: s.notes ?? null,
    };
  });

  const weightEntries: NormalizedWeightRecord[] = parsed.weightEntries.map((w) => {
    const measuredAt = new Date(w.measuredAt);
    return {
      externalId:
        w.externalId?.trim() ||
        buildDeterministicExternalId(parsed.provider, "weight", measuredAt.toISOString()),
      logDate: getLocalDateString(measuredAt, timezone),
      measuredAt,
      weightKg: Number(w.weightKg.toFixed(2)),
      notes: w.notes ?? null,
    };
  });

  const workoutSessions: NormalizedWorkoutRecord[] = parsed.workoutSessions.map((w) => {
    const startedAt = new Date(w.startedAt);
    const endedAt = w.endedAt ? new Date(w.endedAt) : null;
    const computedDuration =
      w.durationMinutes ??
      (endedAt ? Math.max(1, Math.round((endedAt.getTime() - startedAt.getTime()) / 60000)) : null);
    return {
      externalId:
        w.externalId?.trim() ||
        buildDeterministicExternalId(
          parsed.provider,
          "workout",
          `${w.category}:${startedAt.toISOString()}`
        ),
      logDate: getLocalDateString(startedAt, timezone),
      category: w.category,
      title: w.title ?? null,
      startedAt,
      endedAt,
      durationMinutes: computedDuration,
      notes: w.notes ?? null,
    };
  });

  return {
    provider: parsed.provider,
    deviceName,
    activitySummaries,
    sleepSessions,
    weightEntries,
    workoutSessions,
    totalReceived:
      activitySummaries.length +
      sleepSessions.length +
      weightEntries.length +
      workoutSessions.length,
  };
}

/**
 * Splits a single CSV row honoring RFC-4180 double-quoted fields and escaped `""` quotes.
 */
export function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

/**
 * Parses a CSV export (header row + data rows, RFC-4180 quoted fields supported) into a normalized batch.
 */
export function parseWearableCsv(
  csvText: string,
  options: {
    provider?: WearableProviderType;
    deviceName?: string | null;
    timezone?: string;
  } = {}
): NormalizedWearableBatch {
  const lines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new Error("CSV must include a header row and at least one data row.");
  }

  const headers = parseCsvLine(lines[0]!).map((h) => h.trim().toLowerCase());
  const provider = options.provider ?? "GENERIC_CSV";
  const tz = options.timezone ?? DEFAULT_TIMEZONE;

  const activitySummaries: WearableJsonPayload["activitySummaries"] = [];
  const weightEntries: WearableJsonPayload["weightEntries"] = [];
  const sleepSessions: WearableJsonPayload["sleepSessions"] = [];
  const workoutSessions: WearableJsonPayload["workoutSessions"] = [];

  const isGoogleFitTakeout =
    headers.includes("step count") ||
    headers.includes("move minutes count") ||
    headers.includes("walking duration (ms)");

  const effectiveProvider: WearableProviderType =
    options.provider ?? (isGoogleFitTakeout ? "HEALTH_CONNECT" : "GENERIC_CSV");
  const effectiveDeviceName =
    options.deviceName ?? (isGoogleFitTakeout ? "Google Fit Takeout" : null);

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]!);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (cols[idx] !== undefined && cols[idx] !== "") {
        row[h] = cols[idx]!;
      }
    });

    const dateVal = row["date"] ?? row["logdate"] ?? row["log_date"];
    const extId = row["externalid"] ?? row["external_id"];

    const stepsRaw = row["steps"] ?? row["step count"];
    const distRaw = row["distancemeters"] ?? row["distance_meters"] ?? row["distance (m)"];
    const kcalRaw =
      row["activecalorieskcal"] ?? row["calories"] ?? row["calories (kcal)"];
    const restHrRaw = row["restingheartratebpm"] ?? row["resting_hr"];
    const avgHrRaw =
      row["avgheartratebpm"] ?? row["avg_hr"] ?? row["average heart rate (bpm)"];
    const spo2Raw = row["spo2pct"] ?? row["spo2"];

    if (
      dateVal &&
      (stepsRaw || distRaw || kcalRaw || restHrRaw || avgHrRaw || spo2Raw)
    ) {
      const stepsNum = stepsRaw ? Math.round(Number(stepsRaw)) : undefined;
      const distNum = distRaw ? Number(distRaw) : undefined;
      const kcalNum = kcalRaw ? Number(kcalRaw) : undefined;
      const restHrNum = restHrRaw ? Math.round(Number(restHrRaw)) : undefined;
      const avgHrNum = avgHrRaw ? Math.round(Number(avgHrRaw)) : undefined;
      const spo2Num = spo2Raw ? Number(spo2Raw) : undefined;

      if (
        (stepsNum !== undefined && Number.isFinite(stepsNum)) ||
        (distNum !== undefined && Number.isFinite(distNum)) ||
        (kcalNum !== undefined && Number.isFinite(kcalNum)) ||
        (restHrNum !== undefined && Number.isFinite(restHrNum)) ||
        (avgHrNum !== undefined && Number.isFinite(avgHrNum)) ||
        (spo2Num !== undefined && Number.isFinite(spo2Num))
      ) {
        activitySummaries.push({
          externalId: extId,
          date: dateVal,
          steps: stepsNum !== undefined && Number.isFinite(stepsNum) ? stepsNum : undefined,
          distanceMeters: distNum !== undefined && Number.isFinite(distNum) ? distNum : undefined,
          activeCaloriesKcal:
            kcalNum !== undefined && Number.isFinite(kcalNum) ? kcalNum : undefined,
          restingHeartRateBpm:
            restHrNum !== undefined && Number.isFinite(restHrNum) ? restHrNum : undefined,
          avgHeartRateBpm:
            avgHrNum !== undefined && Number.isFinite(avgHrNum) ? avgHrNum : undefined,
          spo2Pct: spo2Num !== undefined && Number.isFinite(spo2Num) ? spo2Num : undefined,
          notes: row["notes"] ?? undefined,
        });
      }
    }

    const weightStr =
      row["weightkg"] ?? row["weight_kg"] ?? row["average weight (kg)"];
    if (weightStr && Number.isFinite(Number(weightStr))) {
      // Use 12:00:00Z for date-only CSV rows so local calendar date matches dateVal across timezones
      const measuredAt =
        row["measuredat"] ??
        row["measured_at"] ??
        (dateVal ? `${dateVal}T12:00:00.000Z` : "");
      if (measuredAt) {
        weightEntries.push({
          externalId: extId ? `${extId}:w` : undefined,
          measuredAt,
          weightKg: Number(weightStr),
        });
      }
    }

    const sleepStart = row["sleepstart"] ?? row["sleep_start"];
    const wakeAt = row["wakeat"] ?? row["wake_at"];
    if (sleepStart && wakeAt) {
      sleepSessions.push({
        externalId: extId ? `${extId}:s` : undefined,
        sleepStart,
        wakeAt,
      });
    }

    // Google Fit Takeout workout durations (ms) or explicit workout CSV columns
    if (dateVal) {
      const googleFitWorkoutCols: Array<{
        col: string;
        category: WearableWorkoutCategory;
        title: string;
      }> = [
        { col: "walking duration (ms)", category: "WALKING", title: "Google Fit Walk" },
        { col: "running duration (ms)", category: "RUNNING", title: "Google Fit Run" },
        { col: "cycling duration (ms)", category: "CYCLING", title: "Google Fit Cycling" },
        {
          col: "strength training duration (ms)",
          category: "STRENGTH",
          title: "Google Fit Strength",
        },
      ];

      for (const spec of googleFitWorkoutCols) {
        const msStr = row[spec.col];
        if (!msStr) continue;
        const mins = Math.round(Number(msStr) / 60000);
        if (Number.isFinite(mins) && mins >= 5 && mins <= 1440) {
          workoutSessions.push({
            externalId: extId
              ? `${extId}:wo:${spec.category.toLowerCase()}`
              : buildDeterministicExternalId(
                  effectiveProvider,
                  "workout",
                  `gfit:${dateVal}:${spec.category}`
                ),
            category: spec.category,
            title: spec.title,
            startedAt: `${dateVal}T07:00:00.000Z`,
            durationMinutes: mins,
          });
        }
      }

      const customWoMin = row["workout_minutes"] ?? row["workoutminutes"];
      if (customWoMin) {
        const mins = Math.round(Number(customWoMin));
        const rawCat = (
          row["workout_category"] ??
          row["workoutcategory"] ??
          "OTHER"
        ).toUpperCase();
        const category = (WORKOUT_CATEGORIES as readonly string[]).includes(rawCat)
          ? (rawCat as WearableWorkoutCategory)
          : "OTHER";
        if (Number.isFinite(mins) && mins >= 1 && mins <= 1440) {
          workoutSessions.push({
            externalId: extId ? `${extId}:wo` : undefined,
            category,
            title: row["workout_title"] ?? row["workouttitle"] ?? undefined,
            startedAt: row["workout_started_at"] ?? `${dateVal}T07:00:00.000Z`,
            durationMinutes: mins,
          });
        }
      }
    }
  }

  return normalizeWearableJson(
    {
      provider: effectiveProvider,
      deviceName: effectiveDeviceName,
      activitySummaries,
      weightEntries,
      sleepSessions,
      workoutSessions,
    },
    tz
  );
}

export interface ExistingWearableState {
  existingActivityExternalIds: Set<string>;
  existingSleepExternalIds: Set<string>;
  existingWeightExternalIds: Set<string>;
  existingWorkoutExternalIds: Set<string>;
  manualActivityDates: Set<string>;
  manualWeightDates: Set<string>;
  manualSleepWindows: Array<{ sleepStart: Date; wakeAt: Date }>;
  manualWorkoutKeys: Set<string>; // `${logDate}:${category}`
}

export interface ClassifiedWearableImport {
  toCreate: {
    activitySummaries: NormalizedActivityRecord[];
    sleepSessions: NormalizedSleepRecord[];
    weightEntries: NormalizedWeightRecord[];
    workoutSessions: NormalizedWorkoutRecord[];
  };
  counts: {
    received: number;
    toCreate: number;
    duplicates: number;
    manualConflicts: number;
  };
  conflictDetails: Array<{ type: string; logDate: string; reason: string }>;
}

function windowsOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}

/**
 * Classifies incoming wearable records into `toCreate`, `duplicates`, and `manualConflicts`.
 * Never overwrites MANUAL entries.
 */
export function classifyWearableImport(
  batch: NormalizedWearableBatch,
  existing: ExistingWearableState
): ClassifiedWearableImport {
  const createActivity: NormalizedActivityRecord[] = [];
  const createSleep: NormalizedSleepRecord[] = [];
  const createWeight: NormalizedWeightRecord[] = [];
  const createWorkout: NormalizedWorkoutRecord[] = [];

  let duplicates = 0;
  let manualConflicts = 0;
  const conflictDetails: Array<{ type: string; logDate: string; reason: string }> = [];

  const seenActIds = new Set(existing.existingActivityExternalIds);
  for (const a of batch.activitySummaries) {
    if (seenActIds.has(a.externalId)) {
      duplicates += 1;
      continue;
    }
    if (existing.manualActivityDates.has(a.logDate)) {
      manualConflicts += 1;
      conflictDetails.push({
        type: "activity",
        logDate: a.logDate,
        reason: "Manual daily activity summary already exists",
      });
      continue;
    }
    seenActIds.add(a.externalId);
    createActivity.push(a);
  }

  const seenSleepIds = new Set(existing.existingSleepExternalIds);
  for (const s of batch.sleepSessions) {
    if (seenSleepIds.has(s.externalId)) {
      duplicates += 1;
      continue;
    }
    const overlapsManual = existing.manualSleepWindows.some((m) =>
      windowsOverlap(s.sleepStart, s.wakeAt, m.sleepStart, m.wakeAt)
    );
    if (overlapsManual) {
      manualConflicts += 1;
      conflictDetails.push({
        type: "sleep",
        logDate: s.logDate,
        reason: "Overlaps an existing manual sleep log",
      });
      continue;
    }
    seenSleepIds.add(s.externalId);
    createSleep.push(s);
  }

  const seenWeightIds = new Set(existing.existingWeightExternalIds);
  for (const w of batch.weightEntries) {
    if (seenWeightIds.has(w.externalId)) {
      duplicates += 1;
      continue;
    }
    if (existing.manualWeightDates.has(w.logDate)) {
      manualConflicts += 1;
      conflictDetails.push({
        type: "weight",
        logDate: w.logDate,
        reason: "Manual weight entry already exists for this date",
      });
      continue;
    }
    seenWeightIds.add(w.externalId);
    createWeight.push(w);
  }

  const seenWorkoutIds = new Set(existing.existingWorkoutExternalIds);
  for (const wo of batch.workoutSessions) {
    if (seenWorkoutIds.has(wo.externalId)) {
      duplicates += 1;
      continue;
    }
    if (existing.manualWorkoutKeys.has(`${wo.logDate}:${wo.category}`)) {
      manualConflicts += 1;
      conflictDetails.push({
        type: "workout",
        logDate: wo.logDate,
        reason: `Manual ${wo.category} workout already exists for this date`,
      });
      continue;
    }
    seenWorkoutIds.add(wo.externalId);
    createWorkout.push(wo);
  }

  const toCreateCount =
    createActivity.length + createSleep.length + createWeight.length + createWorkout.length;

  return {
    toCreate: {
      activitySummaries: createActivity,
      sleepSessions: createSleep,
      weightEntries: createWeight,
      workoutSessions: createWorkout,
    },
    counts: {
      received: batch.totalReceived,
      toCreate: toCreateCount,
      duplicates,
      manualConflicts,
    },
    conflictDetails,
  };
}
