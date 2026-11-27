export type HabitKind = "DAILY" | "WEEKLY";

export interface DefaultHabitDefinition {
  key: string;
  label: string;
  kind: HabitKind;
  targetCount: number | null;
  icon: string;
  sortOrder: number;
  alternatives?: readonly { key: string; label: string }[];
}

export const PROTEIN_ALTERNATIVES = [
  { key: "eggs", label: "Eggs" },
  { key: "paneer", label: "Paneer" },
  { key: "soya", label: "Soya" },
  { key: "chicken", label: "Chicken" },
  { key: "fish", label: "Fish" },
  { key: "pulses", label: "Pulses / Dal" },
  { key: "other", label: "Other" },
] as const;

export const DEFAULT_HABIT_DEFINITIONS: readonly DefaultHabitDefinition[] = [
  {
    key: "protein",
    label: "Protein",
    kind: "DAILY",
    targetCount: null,
    icon: "egg",
    sortOrder: 1,
    alternatives: PROTEIN_ALTERNATIVES,
  },
  {
    key: "dairy",
    label: "Dairy",
    kind: "DAILY",
    targetCount: null,
    icon: "milk",
    sortOrder: 2,
  },
  {
    key: "fruits",
    label: "Fruits",
    kind: "DAILY",
    targetCount: null,
    icon: "apple",
    sortOrder: 3,
  },
  {
    key: "vegetables",
    label: "Vegetables",
    kind: "DAILY",
    targetCount: null,
    icon: "salad",
    sortOrder: 4,
  },
  {
    key: "pulses",
    label: "Pulses",
    kind: "DAILY",
    targetCount: null,
    icon: "bean",
    sortOrder: 5,
  },
  {
    key: "healthy_fats",
    label: "Healthy fats",
    kind: "DAILY",
    targetCount: null,
    icon: "nut",
    sortOrder: 6,
  },
  {
    key: "leafy_greens",
    label: "Green leafy vegetables",
    kind: "WEEKLY",
    targetCount: 4,
    icon: "leaf",
    sortOrder: 7,
  },
  {
    key: "soya_chunks",
    label: "Soya chunks",
    kind: "WEEKLY",
    targetCount: 3,
    icon: "utensils",
    sortOrder: 8,
  },
  {
    key: "chicken_or_fish",
    label: "Chicken or fish",
    kind: "WEEKLY",
    targetCount: 2,
    icon: "fish",
    sortOrder: 9,
  },
  {
    key: "strength_training",
    label: "Strength training",
    kind: "WEEKLY",
    targetCount: 3,
    icon: "dumbbell",
    sortOrder: 10,
  },
  {
    key: "weight_recordings",
    label: "Weight recordings",
    kind: "WEEKLY",
    targetCount: 3,
    icon: "scale",
    sortOrder: 11,
  },
];

export const MAX_EDITABLE_DAYS_PAST = 14;
export const DEFAULT_TIMEZONE = "Asia/Kolkata";

/**
 * Formats a Date into YYYY-MM-DD in the given IANA timezone (default Asia/Kolkata).
 */
export function getLocalDateString(
  date: Date,
  timeZone: string = DEFAULT_TIMEZONE
): string {
  const safeTz = isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIMEZONE;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function isValidIsoDateString(isoDate: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === isoDate;
}

export function parseDateStringToUtcDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00.000Z`);
}

export function addDaysToDateString(isoDate: string, deltaDays: number): string {
  const d = parseDateStringToUtcDate(isoDate);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/**
 * Returns the Monday-to-Sunday week bounds (YYYY-MM-DD) containing `isoDate`.
 */
export function getMondayToSundayWeek(isoDate: string): {
  weekStart: string;
  weekEnd: string;
} {
  const d = parseDateStringToUtcDate(isoDate);
  const utcDay = d.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  const weekStart = addDaysToDateString(isoDate, diffToMonday);
  const weekEnd = addDaysToDateString(weekStart, 6);
  return { weekStart, weekEnd };
}

export type DateValidationResult =
  | { ok: true; date: string }
  | { ok: false; code: "INVALID_DATE" | "FUTURE_DATE" | "DATE_TOO_OLD"; message: string };

export function validateViewDate(
  requestedDate: string | undefined,
  userToday: string
): DateValidationResult {
  const target = requestedDate ?? userToday;
  if (!isValidIsoDateString(target)) {
    return { ok: false, code: "INVALID_DATE", message: "Date must be a valid YYYY-MM-DD" };
  }
  if (target > userToday) {
    return {
      ok: false,
      code: "FUTURE_DATE",
      message: "Future dates cannot be viewed or logged.",
    };
  }
  return { ok: true, date: target };
}

export function validateEditableDate(
  requestedDate: string | undefined,
  userToday: string
): DateValidationResult {
  const viewCheck = validateViewDate(requestedDate, userToday);
  if (!viewCheck.ok) return viewCheck;
  const earliestAllowed = addDaysToDateString(userToday, -MAX_EDITABLE_DAYS_PAST);
  if (viewCheck.date < earliestAllowed) {
    return {
      ok: false,
      code: "DATE_TOO_OLD",
      message: `Dates older than ${MAX_EDITABLE_DAYS_PAST} days cannot be edited.`,
    };
  }
  return viewCheck;
}

export function getDailyRequiredQuantity(habitKey: string): number {
  return habitKey === "fruits" ? 2 : 1;
}

export function isDailyHabitDone(habitKey: string, loggedQuantity: number): boolean {
  return loggedQuantity >= getDailyRequiredQuantity(habitKey);
}

/**
 * Resolves the WATER_ML target effective on `logDate` (user's local date),
 * picking the latest version whose effectiveFrom local date <= logDate.
 */
export function resolveWaterTargetForDate(
  waterTargets: ReadonlyArray<{ value: number; effectiveFrom: Date; createdAt: Date }>,
  logDate: string,
  timeZone: string = DEFAULT_TIMEZONE
): number | null {
  const sorted = [...waterTargets].sort((a, b) => {
    const effDiff = b.effectiveFrom.getTime() - a.effectiveFrom.getTime();
    if (effDiff !== 0) return effDiff;
    return b.createdAt.getTime() - a.createdAt.getTime();
  });

  for (const row of sorted) {
    const effectiveDate = getLocalDateString(row.effectiveFrom, timeZone);
    if (effectiveDate <= logDate) {
      return row.value;
    }
  }

  return null;
}

export interface HabitLogForAggregation {
  habitKey: string;
  logDate: Date;
  quantity: number;
  source: string;
  sourceRecordId?: string | null;
}

/**
 * Aggregates habit quantities by habitKey -> YYYY-MM-DD -> quantity.
 * Reconciliation rule: for each (habitKey, date), if derived entries exist
 * (e.g. `source === "SYSTEM"` or `sourceRecordId != null`), they count and any
 * manual +1 on that date does not add to them; otherwise manual entries count.
 */
export function aggregateHabitQuantitiesByDate(
  logs: ReadonlyArray<HabitLogForAggregation>
): Map<string, Map<string, number>> {
  const buckets = new Map<string, Map<string, { derived: number; manual: number }>>();

  for (const log of logs) {
    const dStr = log.logDate.toISOString().slice(0, 10);
    let dateMap = buckets.get(log.habitKey);
    if (!dateMap) {
      dateMap = new Map();
      buckets.set(log.habitKey, dateMap);
    }
    const bucket = dateMap.get(dStr) ?? { derived: 0, manual: 0 };
    const isDerived = log.source === "SYSTEM" || Boolean(log.sourceRecordId);
    if (isDerived) {
      // Derived records for a given date count once per day for weight_recordings,
      // or sum derived quantities when distinct derived records exist.
      bucket.derived = Math.max(bucket.derived, log.quantity);
    } else {
      bucket.manual += log.quantity;
    }
    dateMap.set(dStr, bucket);
  }

  const result = new Map<string, Map<string, number>>();
  for (const [habitKey, dateMap] of buckets.entries()) {
    const qtyMap = new Map<string, number>();
    for (const [dStr, bucket] of dateMap.entries()) {
      qtyMap.set(dStr, bucket.derived > 0 ? bucket.derived : bucket.manual);
    }
    result.set(habitKey, qtyMap);
  }
  return result;
}
