/**
 * Domain logic for Phase 3A health tracking: weight, body measurements,
 * sleep, outdoor time, and daily check-ins.
 *
 * All functions are pure and independently testable.
 */

import { DEFAULT_TIMEZONE, getMondayToSundayWeek } from "./habits.js";
import { bmiCategory, calcBmi, type BmiAssessment } from "./nutrition.js";

// ─── Weight ──────────────────────────────────────────────────────────────────

export interface WeightEntryInput {
  logDate: string; // YYYY-MM-DD in user's local timezone
  measuredAt: Date;
  weightKg: number;
}

export interface WeeklyWeightAverage {
  weekStart: string; // Monday YYYY-MM-DD
  weekEnd: string;   // Sunday YYYY-MM-DD
  avgKg: number;
  count: number;
}

export interface MonthlyWeightAverage {
  month: string; // YYYY-MM
  avgKg: number;
  count: number;
}

export interface WeightStats {
  latestWeightKg: number | null;
  latestDate: string | null;
  earliestWeightKg: number | null;
  currentWeekAvgKg: number | null;
  previousWeekAvgKg: number | null;
  changeFromPreviousWeekKg: number | null;
  changeSinceStartKg: number | null;
  distanceFromTargetKg: number | null;
  weeklyAverages: WeeklyWeightAverage[];
  monthlyAverages: MonthlyWeightAverage[];
  bmi: BmiAssessment | null;
}

/**
 * Computes weekly (Monday-start) and monthly weight averages, deltas,
 * distance from target, and BMI (reusing the age-aware BMI helper).
 */
export function computeWeightStats(
  entries: ReadonlyArray<WeightEntryInput>,
  options: {
    targetWeightKg?: number | null;
    heightCm?: number | null;
    ageYears?: number | null;
  } = {}
): WeightStats {
  if (entries.length === 0) {
    return {
      latestWeightKg: null,
      latestDate: null,
      earliestWeightKg: null,
      currentWeekAvgKg: null,
      previousWeekAvgKg: null,
      changeFromPreviousWeekKg: null,
      changeSinceStartKg: null,
      distanceFromTargetKg: null,
      weeklyAverages: [],
      monthlyAverages: [],
      bmi: null,
    };
  }

  const sorted = [...entries].sort(
    (a, b) => a.measuredAt.getTime() - b.measuredAt.getTime()
  );
  const earliest = sorted[0]!;
  const latest = sorted[sorted.length - 1]!;

  // Group by Monday-to-Sunday week
  const weekBuckets = new Map<
    string,
    { weekStart: string; weekEnd: string; sum: number; count: number }
  >();
  const monthBuckets = new Map<string, { sum: number; count: number }>();

  for (const e of sorted) {
    const { weekStart, weekEnd } = getMondayToSundayWeek(e.logDate);
    const wb = weekBuckets.get(weekStart) ?? {
      weekStart,
      weekEnd,
      sum: 0,
      count: 0,
    };
    wb.sum += e.weightKg;
    wb.count += 1;
    weekBuckets.set(weekStart, wb);

    const monthKey = e.logDate.slice(0, 7);
    const mb = monthBuckets.get(monthKey) ?? { sum: 0, count: 0 };
    mb.sum += e.weightKg;
    mb.count += 1;
    monthBuckets.set(monthKey, mb);
  }

  const weeklyAverages: WeeklyWeightAverage[] = Array.from(weekBuckets.values())
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
    .map((w) => ({
      weekStart: w.weekStart,
      weekEnd: w.weekEnd,
      avgKg: Number((w.sum / w.count).toFixed(2)),
      count: w.count,
    }));

  const monthlyAverages: MonthlyWeightAverage[] = Array.from(monthBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, m]) => ({
      month,
      avgKg: Number((m.sum / m.count).toFixed(2)),
      count: m.count,
    }));

  const currentWeek = weeklyAverages[weeklyAverages.length - 1] ?? null;
  const previousWeek =
    weeklyAverages.length >= 2 ? weeklyAverages[weeklyAverages.length - 2]! : null;

  const currentWeekAvgKg = currentWeek?.avgKg ?? null;
  const previousWeekAvgKg = previousWeek?.avgKg ?? null;
  const changeFromPreviousWeekKg =
    currentWeekAvgKg !== null && previousWeekAvgKg !== null
      ? Number((currentWeekAvgKg - previousWeekAvgKg).toFixed(2))
      : null;

  const changeSinceStartKg =
    sorted.length >= 2
      ? Number((latest.weightKg - earliest.weightKg).toFixed(2))
      : 0;

  const distanceFromTargetKg =
    options.targetWeightKg !== undefined && options.targetWeightKg !== null
      ? Number((latest.weightKg - options.targetWeightKg).toFixed(2))
      : null;

  let bmi: BmiAssessment | null = null;
  if (
    options.heightCm !== undefined &&
    options.heightCm !== null &&
    options.heightCm > 0 &&
    options.ageYears !== undefined &&
    options.ageYears !== null
  ) {
    const rawBmi = calcBmi(latest.weightKg, options.heightCm);
    bmi = bmiCategory(rawBmi, options.ageYears);
  }

  return {
    latestWeightKg: latest.weightKg,
    latestDate: latest.logDate,
    earliestWeightKg: earliest.weightKg,
    currentWeekAvgKg,
    previousWeekAvgKg,
    changeFromPreviousWeekKg,
    changeSinceStartKg,
    distanceFromTargetKg,
    weeklyAverages,
    monthlyAverages,
    bmi,
  };
}

// ─── Sleep & Circular Mean ───────────────────────────────────────────────────

/**
 * Extracts local minutes since midnight (0..1439) for a Date in `timeZone`.
 */
export function getLocalMinutesOfDay(
  date: Date,
  timeZone: string = DEFAULT_TIMEZONE
): number {
  const safeTz = isValidTz(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: safeTz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const hourRaw = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  const hour = hourRaw === 24 ? 0 : hourRaw;
  return hour * 60 + minute;
}

function isValidTz(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Computes the circular mean of times-of-day (in minutes 0..1439).
 * Correctly wraps around midnight (e.g. 23:30 and 00:30 -> 00:00).
 */
export function circularMeanTimeMinutes(
  minutesList: ReadonlyArray<number>
): number | null {
  if (minutesList.length === 0) return null;

  let sinSum = 0;
  let cosSum = 0;
  const TWO_PI = 2 * Math.PI;

  for (const m of minutesList) {
    const wrapped = ((m % 1440) + 1440) % 1440;
    const angle = (wrapped / 1440) * TWO_PI;
    sinSum += Math.sin(angle);
    cosSum += Math.cos(angle);
  }

  const meanSin = sinSum / minutesList.length;
  const meanCos = cosSum / minutesList.length;

  // If vectors cancel out completely, fall back to 0
  if (Math.hypot(meanSin, meanCos) < 1e-9) return 0;

  let meanAngle = Math.atan2(meanSin, meanCos);
  if (meanAngle < 0) meanAngle += TWO_PI;

  return Math.round((meanAngle / TWO_PI) * 1440) % 1440;
}

/**
 * Formats minutes since midnight (0..1439) as "HH:MM".
 */
export function formatMinutesAsHHMM(minutes: number): string {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(wrapped / 60)).padStart(2, "0");
  const mm = String(wrapped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export interface SleepEntryInput {
  sleepStart: Date;
  wakeAt: Date;
  durationMinutes: number;
}

export interface SleepStats {
  entryCount: number;
  avgDurationMinutes: number | null;
  avgBedtime: string | null;
  avgWakeTime: string | null;
}

/**
 * Computes average sleep duration and circular mean bedtime & wake time.
 */
export function computeSleepStats(
  entries: ReadonlyArray<SleepEntryInput>,
  timeZone: string = DEFAULT_TIMEZONE
): SleepStats {
  if (entries.length === 0) {
    return {
      entryCount: 0,
      avgDurationMinutes: null,
      avgBedtime: null,
      avgWakeTime: null,
    };
  }

  const totalDur = entries.reduce((acc, e) => acc + e.durationMinutes, 0);
  const avgDurationMinutes = Math.round(totalDur / entries.length);

  const bedMinutes = entries.map((e) => getLocalMinutesOfDay(e.sleepStart, timeZone));
  const wakeMinutes = entries.map((e) => getLocalMinutesOfDay(e.wakeAt, timeZone));

  const meanBed = circularMeanTimeMinutes(bedMinutes);
  const meanWake = circularMeanTimeMinutes(wakeMinutes);

  return {
    entryCount: entries.length,
    avgDurationMinutes,
    avgBedtime: meanBed !== null ? formatMinutesAsHHMM(meanBed) : null,
    avgWakeTime: meanWake !== null ? formatMinutesAsHHMM(meanWake) : null,
  };
}

// ─── Outdoor ─────────────────────────────────────────────────────────────────

export function computeOutdoorWeeklyTotal(
  entries: ReadonlyArray<{ logDate: string; minutes: number }>,
  weekStart: string,
  weekEnd: string
): number {
  return entries
    .filter((e) => e.logDate >= weekStart && e.logDate <= weekEnd)
    .reduce((sum, e) => sum + e.minutes, 0);
}

// ─── Labels ──────────────────────────────────────────────────────────────────

export const SLEEP_QUALITY_LABELS: Readonly<Record<number, string>> = {
  1: "Very poor",
  2: "Poor",
  3: "Okay",
  4: "Good",
  5: "Restful",
};

export const CHECKIN_ENERGY_LABELS: Readonly<Record<number, string>> = {
  1: "Exhausted",
  2: "Low",
  3: "Moderate",
  4: "Good",
  5: "Energised",
};

export const CHECKIN_APPETITE_LABELS: Readonly<Record<number, string>> = {
  1: "None",
  2: "Low",
  3: "Normal",
  4: "Strong",
  5: "Very hungry",
};

export const CHECKIN_WELLNESS_LABELS: Readonly<Record<number, string>> = {
  1: "Unwell",
  2: "Off",
  3: "Okay",
  4: "Good",
  5: "Great",
};

export const TIME_OF_DAY_LABELS = {
  MORNING: "Morning",
  MIDDAY: "Midday",
  AFTERNOON: "Afternoon",
  EVENING: "Evening",
  UNKNOWN: "Not specified",
} as const;
