/**
 * Pure domain logic for Supplement Tracking:
 * - Schedule due-date evaluation (daily, selected weekdays, multiple daily, custom, as-needed)
 * - Today's schedule status resolution (TAKEN / SKIPPED / PENDING)
 * - Weekly & monthly consistency calculations (skipped never counts as taken)
 * - Ingredient consumption summary & overlap detection (kept strictly separate from food nutrients)
 */

export type SupplementFrequencyKey =
  | "DAILY"
  | "WEEKDAYS"
  | "MULTIPLE_DAILY"
  | "CUSTOM"
  | "AS_NEEDED";

export type SupplementIntakeStatusKey = "TAKEN" | "SKIPPED";

export interface ScheduleInput {
  id: string;
  supplementId: string;
  supplementName: string;
  doseQuantity: number;
  doseUnit: string;
  frequency: SupplementFrequencyKey;
  weekdays: ReadonlyArray<number>; // 0=Sun..6=Sat
  scheduledTime: string; // "HH:MM"
  startDate: string; // YYYY-MM-DD
  endDate: string | null;
  reminderEnabled: boolean;
  isPaused: boolean;
}

export interface IntakeInput {
  id: string;
  supplementId: string;
  scheduleId: string | null;
  quantity: number;
  unit: string;
  logDate: string; // YYYY-MM-DD
  status: SupplementIntakeStatusKey;
}

/**
 * Returns true if `schedule` is active and scheduled to occur on `dateStr` (YYYY-MM-DD).
 * AS_NEEDED schedules are never automatically due.
 */
export function isScheduleDueOnDate(
  schedule: Pick<ScheduleInput, "frequency" | "weekdays" | "startDate" | "endDate" | "isPaused">,
  dateStr: string
): boolean {
  if (schedule.isPaused) return false;
  if (dateStr < schedule.startDate) return false;
  if (schedule.endDate && dateStr > schedule.endDate) return false;
  if (schedule.frequency === "AS_NEEDED") return false;

  if (schedule.frequency === "WEEKDAYS" || schedule.frequency === "CUSTOM") {
    if (schedule.weekdays.length === 0) return false;
    const d = new Date(`${dateStr}T00:00:00.000Z`);
    const weekday = d.getUTCDay(); // 0..6
    return schedule.weekdays.includes(weekday);
  }

  return true; // DAILY, MULTIPLE_DAILY
}

export interface DueDoseStatus {
  scheduleId: string;
  supplementId: string;
  supplementName: string;
  doseQuantity: number;
  doseUnit: string;
  scheduledTime: string;
  reminderEnabled: boolean;
  status: "TAKEN" | "SKIPPED" | "PENDING";
  intakeId: string | null;
}

/**
 * Resolves each due schedule on `dateStr` to TAKEN, SKIPPED, or PENDING.
 * Never marks a scheduled dose as taken automatically.
 */
export function resolveScheduleStatusesForDate(
  schedules: ReadonlyArray<ScheduleInput>,
  intakesOnDate: ReadonlyArray<IntakeInput>,
  dateStr: string
): DueDoseStatus[] {
  const due = schedules
    .filter((s) => isScheduleDueOnDate(s, dateStr))
    .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));

  // Match explicit scheduleId first; reserve ad-hoc (scheduleId === null) intakes 1-to-1
  const consumedAdHocIds = new Set<string>();

  return due.map((sched) => {
    let match = intakesOnDate.find((i) => i.scheduleId === sched.id);
    if (!match) {
      match = intakesOnDate.find(
        (i) =>
          i.scheduleId === null &&
          i.supplementId === sched.supplementId &&
          !consumedAdHocIds.has(i.id)
      );
      if (match) {
        consumedAdHocIds.add(match.id);
      }
    }

    return {
      scheduleId: sched.id,
      supplementId: sched.supplementId,
      supplementName: sched.supplementName,
      doseQuantity: sched.doseQuantity,
      doseUnit: sched.doseUnit,
      scheduledTime: sched.scheduledTime,
      reminderEnabled: sched.reminderEnabled,
      status: match ? match.status : "PENDING",
      intakeId: match ? match.id : null,
    };
  });
}

export interface ConsistencySummary {
  expectedDoses: number;
  takenDoses: number;
  skippedDoses: number;
  completionPct: number | null;
}

/**
 * Computes supplement adherence across [startDate, endDate] inclusive.
 * Skipped doses never count as taken.
 */
export function computeSupplementConsistency(
  schedules: ReadonlyArray<ScheduleInput>,
  intakes: ReadonlyArray<IntakeInput>,
  startDate: string,
  endDate: string
): ConsistencySummary {
  let expectedDoses = 0;
  let takenDoses = 0;
  let skippedDoses = 0;

  const cursor = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);

  while (cursor.getTime() <= end.getTime()) {
    const dateStr = cursor.toISOString().slice(0, 10);
    const dayIntakes = intakes.filter((i) => i.logDate === dateStr);
    const statuses = resolveScheduleStatusesForDate(schedules, dayIntakes, dateStr);
    expectedDoses += statuses.length;
    for (const st of statuses) {
      if (st.status === "TAKEN") takenDoses += 1;
      else if (st.status === "SKIPPED") skippedDoses += 1;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  // Also include ad-hoc TAKEN intakes if no schedule was expected (only when expected > 0 we keep bounded 0..100)
  const completionPct =
    expectedDoses > 0 ? Math.min(100, Math.round((takenDoses / expectedDoses) * 100)) : null;

  return { expectedDoses, takenDoses, skippedDoses, completionPct };
}

export interface IngredientConsumptionSummary {
  ingredientName: string;
  unit: string;
  totalAmount: number;
  supplementNames: string[];
}

export interface OverlappingIngredientNotice {
  ingredientName: string;
  supplementNames: string[];
}

/**
 * Sums consumed supplement ingredients (TAKEN intakes only; SKIPPED excluded)
 * and identifies overlapping ingredients across active supplements.
 * Kept strictly separate from dietary food nutrients.
 */
export function summarizeSupplementIngredients(
  takenIntakes: ReadonlyArray<{
    supplementName: string;
    quantity: number;
    ingredients: ReadonlyArray<{ name: string; amount: number; unit: string }>;
  }>,
  activeSupplements: ReadonlyArray<{
    name: string;
    ingredients: ReadonlyArray<{ name: string }>;
  }>
): {
  totals: IngredientConsumptionSummary[];
  overlaps: OverlappingIngredientNotice[];
} {
  const agg = new Map<
    string,
    { ingredientName: string; unit: string; totalAmount: number; supplementNames: Set<string> }
  >();

  for (const intake of takenIntakes) {
    for (const ing of intake.ingredients) {
      const key = `${ing.name.trim().toLowerCase()}::${ing.unit.trim().toLowerCase()}`;
      const existing = agg.get(key) ?? {
        ingredientName: ing.name.trim(),
        unit: ing.unit.trim(),
        totalAmount: 0,
        supplementNames: new Set<string>(),
      };
      existing.totalAmount = Number((existing.totalAmount + ing.amount * intake.quantity).toFixed(2));
      existing.supplementNames.add(intake.supplementName);
      agg.set(key, existing);
    }
  }

  const totals: IngredientConsumptionSummary[] = Array.from(agg.values())
    .map((x) => ({
      ingredientName: x.ingredientName,
      unit: x.unit,
      totalAmount: x.totalAmount,
      supplementNames: Array.from(x.supplementNames),
    }))
    .sort((a, b) => a.ingredientName.localeCompare(b.ingredientName));

  // Detect overlapping ingredients across active supplements
  const activeMap = new Map<string, { display: string; supps: Set<string> }>();
  for (const sup of activeSupplements) {
    for (const ing of sup.ingredients) {
      const key = ing.name.trim().toLowerCase();
      const entry = activeMap.get(key) ?? { display: ing.name.trim(), supps: new Set<string>() };
      entry.supps.add(sup.name);
      activeMap.set(key, entry);
    }
  }

  const overlaps: OverlappingIngredientNotice[] = [];
  for (const entry of activeMap.values()) {
    if (entry.supps.size > 1) {
      overlaps.push({
        ingredientName: entry.display,
        supplementNames: Array.from(entry.supps),
      });
    }
  }

  return { totals, overlaps };
}

export interface SupplementRefillStatus {
  servingsRemaining: number | null;
  lowStockThreshold: number | null;
  estimatedDaysLeft: number | null;
  isLowStock: boolean;
}

/**
 * Estimates days of supplement bottle remaining based on active schedules & current servings count.
 */
export function computeSupplementRefillStatus(input: {
  servingsRemaining: number | null;
  lowStockThreshold: number | null;
  activeSchedules: ReadonlyArray<
    Pick<ScheduleInput, "doseQuantity" | "frequency" | "weekdays" | "isPaused">
  >;
}): SupplementRefillStatus {
  const { servingsRemaining, lowStockThreshold, activeSchedules } = input;
  if (servingsRemaining === null || servingsRemaining === undefined) {
    return {
      servingsRemaining: null,
      lowStockThreshold: lowStockThreshold ?? null,
      estimatedDaysLeft: null,
      isLowStock: false,
    };
  }

  const safeRemaining = Math.max(0, Number(servingsRemaining.toFixed(2)));
  let dailyServings = 0;
  for (const sc of activeSchedules) {
    if (sc.isPaused || sc.frequency === "AS_NEEDED") continue;
    if (sc.frequency === "WEEKDAYS" || sc.frequency === "CUSTOM") {
      const daysPerWeek = Math.max(0, Math.min(7, sc.weekdays.length));
      dailyServings += (sc.doseQuantity * daysPerWeek) / 7;
    } else {
      dailyServings += sc.doseQuantity;
    }
  }

  const estimatedDaysLeft =
    dailyServings > 0 ? Math.max(0, Math.floor(safeRemaining / dailyServings)) : null;

  const threshold = lowStockThreshold ?? 7;
  const isLowStock = safeRemaining <= threshold;

  return {
    servingsRemaining: safeRemaining,
    lowStockThreshold: lowStockThreshold ?? null,
    estimatedDaysLeft,
    isLowStock,
  };
}

