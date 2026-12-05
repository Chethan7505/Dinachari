/**
 * Pure domain logic for Batch 4:
 * - Flexible Life Modes (Sick / Rest, Exam Week, Travel, Home / Festival)
 * - Neutral Missed-Habit Skip Context Tags & Gentle Weekly Reflection Summaries
 * - Custom Water Bottle Presets Validation
 *
 * Strictly non-medical, non-judgemental, zero streak-guilt copy.
 */

export const LIFE_MODE_TYPES = [
  "SICK_REST",
  "EXAM_WEEK",
  "TRAVEL",
  "FESTIVAL_HOME",
] as const;

export type LifeModeTypeValue = (typeof LIFE_MODE_TYPES)[number];

export interface LifeModePresetMeta {
  mode: LifeModeTypeValue;
  label: string;
  shortLabel: string;
  description: string;
  gentleNote: string;
  defaultPauseReminders: boolean;
  defaultSoftenTargets: boolean;
}

export const LIFE_MODE_PRESETS: Record<LifeModeTypeValue, LifeModePresetMeta> = {
  SICK_REST: {
    mode: "SICK_REST",
    label: "Sick / Rest day",
    shortLabel: "Resting",
    description: "Focus on fluids, light meals, and sleep without target pressure.",
    gentleNote:
      "Rest comes first — daily targets are softened. If you feel unwell, please consult a qualified doctor.",
    defaultPauseReminders: true,
    defaultSoftenTargets: true,
  },
  EXAM_WEEK: {
    mode: "EXAM_WEEK",
    label: "Exam / Busy week",
    shortLabel: "Exam week",
    description: "Keep routines simple with quick meals and hydration during hectic study days.",
    gentleNote:
      "Busy week mode is on — simple meals and steady water are more than enough right now.",
    defaultPauseReminders: false,
    defaultSoftenTargets: true,
  },
  TRAVEL: {
    mode: "TRAVEL",
    label: "Travel",
    shortLabel: "Travelling",
    description: "Log whatever is convenient on the road without worrying about exact numbers.",
    gentleNote:
      "Travel mode is on — rough estimates and flexible meal times are completely fine.",
    defaultPauseReminders: true,
    defaultSoftenTargets: true,
  },
  FESTIVAL_HOME: {
    mode: "FESTIVAL_HOME",
    label: "Home / Festival",
    shortLabel: "Home / Festival",
    description: "Enjoy family meals and celebrations without tracking pressure.",
    gentleNote:
      "Home & festival mode is on — enjoy your time with family and return to your usual rhythm whenever you are ready.",
    defaultPauseReminders: false,
    defaultSoftenTargets: true,
  },
};

export interface LifeModePeriodInput {
  id: string;
  mode: LifeModeTypeValue;
  startDate: string; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD or null (open-ended)
  pauseReminders: boolean;
  softenTargets: boolean;
  note: string | null;
  deletedAt: Date | null;
  createdAt: Date;
}

export interface ActiveLifeModeSummary {
  id: string;
  mode: LifeModeTypeValue;
  label: string;
  shortLabel: string;
  gentleNote: string;
  startDate: string;
  endDate: string | null;
  pauseReminders: boolean;
  softenTargets: boolean;
  note: string | null;
}

/**
 * Resolves the active life mode for `dateStr` (YYYY-MM-DD), choosing the most recently
 * created non-deleted period whose [startDate, endDate] range covers `dateStr`.
 */
export function resolveActiveLifeMode(
  periods: ReadonlyArray<LifeModePeriodInput>,
  dateStr: string
): ActiveLifeModeSummary | null {
  const matching = periods
    .filter(
      (p) =>
        p.deletedAt === null &&
        p.startDate <= dateStr &&
        (p.endDate === null || p.endDate >= dateStr)
    )
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

  const active = matching[0];
  if (!active) return null;

  const meta = LIFE_MODE_PRESETS[active.mode];
  return {
    id: active.id,
    mode: active.mode,
    label: meta.label,
    shortLabel: meta.shortLabel,
    gentleNote: meta.gentleNote,
    startDate: active.startDate,
    endDate: active.endDate,
    pauseReminders: active.pauseReminders,
    softenTargets: active.softenTargets,
    note: active.note,
  };
}

export const SKIP_REASON_TAGS = [
  { key: "BUSY_EXAMS", label: "Busy / Exams" },
  { key: "NOT_IN_PG", label: "Not served in PG" },
  { key: "OUT_OF_STOCK", label: "Out of stock" },
  { key: "LOW_APPETITE", label: "Low appetite" },
  { key: "TRAVELLING", label: "Travelling" },
  { key: "RESTING", label: "Resting" },
] as const;

export type SkipReasonTagKey = (typeof SKIP_REASON_TAGS)[number]["key"];

export const SKIP_REASON_TAG_MAP: Record<string, string> = Object.fromEntries(
  SKIP_REASON_TAGS.map((t) => [t.key, t.label])
);

export interface WeeklyPatternSummary {
  topConsistentHabits: Array<{
    habitKey: string;
    label: string;
    daysCompleted: number;
  }>;
  recurringContexts: Array<{
    habitKey: string;
    habitLabel: string;
    reasonTag: string;
    reasonLabel: string;
    count: number;
  }>;
  totalHabitCheckIns: number;
  totalContextNotes: number;
}

/**
 * Computes purely descriptive weekly habit highlights and recurring skip contexts.
 * Never frames skipped habits as failures.
 */
export function summarizeWeeklyHabitPatterns(
  habits: ReadonlyArray<{ key: string; label: string; kind: "DAILY" | "WEEKLY"; isActive: boolean }>,
  logs: ReadonlyArray<{ habitKey: string; logDate: string; quantity: number }>,
  skipContexts: ReadonlyArray<{ habitKey: string; logDate: string; reasonTag: string }>,
  weekStart: string,
  weekEnd: string
): WeeklyPatternSummary {
  const labelMap = new Map(habits.map((h) => [h.key, h.label]));

  const daysByHabit = new Map<string, Set<string>>();
  let totalHabitCheckIns = 0;

  for (const log of logs) {
    if (log.logDate < weekStart || log.logDate > weekEnd || log.quantity <= 0) continue;
    totalHabitCheckIns += 1;
    let set = daysByHabit.get(log.habitKey);
    if (!set) {
      set = new Set();
      daysByHabit.set(log.habitKey, set);
    }
    set.add(log.logDate);
  }

  const topConsistentHabits = Array.from(daysByHabit.entries())
    .map(([habitKey, dateSet]) => ({
      habitKey,
      label: labelMap.get(habitKey) ?? habitKey,
      daysCompleted: dateSet.size,
    }))
    .sort((a, b) => b.daysCompleted - a.daysCompleted || a.label.localeCompare(b.label))
    .slice(0, 4);

  const contextCounts = new Map<string, { habitKey: string; reasonTag: string; count: number }>();
  let totalContextNotes = 0;

  for (const ctx of skipContexts) {
    if (ctx.logDate < weekStart || ctx.logDate > weekEnd) continue;
    totalContextNotes += 1;
    const composite = `${ctx.habitKey}::${ctx.reasonTag}`;
    const existing = contextCounts.get(composite);
    if (existing) {
      existing.count += 1;
    } else {
      contextCounts.set(composite, {
        habitKey: ctx.habitKey,
        reasonTag: ctx.reasonTag,
        count: 1,
      });
    }
  }

  const recurringContexts = Array.from(contextCounts.values())
    .map((c) => ({
      habitKey: c.habitKey,
      habitLabel: labelMap.get(c.habitKey) ?? c.habitKey,
      reasonTag: c.reasonTag,
      reasonLabel: SKIP_REASON_TAG_MAP[c.reasonTag] ?? c.reasonTag,
      count: c.count,
    }))
    .sort((a, b) => b.count - a.count || a.habitLabel.localeCompare(b.habitLabel))
    .slice(0, 5);

  return {
    topConsistentHabits,
    recurringContexts,
    totalHabitCheckIns,
    totalContextNotes,
  };
}

export const DEFAULT_WATER_PRESETS_ML = [250, 500, 750] as const;

/**
 * Sanitizes and validates custom hydration quick-add presets (2–4 distinct ascending values in 50–2000 ml).
 */
export function normalizeWaterPresets(presets: ReadonlyArray<number> | null | undefined): number[] {
  if (!presets || presets.length === 0) {
    return [...DEFAULT_WATER_PRESETS_ML];
  }
  const unique = Array.from(
    new Set(
      presets
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isFinite(n) && n >= 50 && n <= 2000)
    )
  ).sort((a, b) => a - b);

  if (unique.length < 2) {
    return [...DEFAULT_WATER_PRESETS_ML];
  }
  return unique.slice(0, 4);
}
