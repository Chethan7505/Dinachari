/**
 * Pure domain logic for Phase 6 Weekly & Monthly Analytics Reports.
 * Zero database access. Reuses existing domain helpers without duplicating them.
 */

import { summarizeMonthlyExpenses, type ExpenseCategoryKey, type MonthlyExpenseSummary } from "./expenses.js";
import { sumNutrients } from "./foods.js";
import {
  DEFAULT_TIMEZONE,
  addDaysToDateString,
  aggregateHabitQuantitiesByDate,
  getDailyRequiredQuantity,
  getMondayToSundayWeek,
  isValidIsoDateString,
  parseDateStringToUtcDate,
} from "./habits.js";
import { circularMeanTimeMinutes, formatMinutesAsHHMM } from "./health.js";

export type AnalyticsPeriodMode = "weekly" | "monthly";

export interface PeriodBounds {
  period: AnalyticsPeriodMode;
  startDate: string;
  endDate: string;
  prevStartDate: string;
  prevEndDate: string;
  totalDays: number;
  label: string;
  prevLabel: string;
}

export function getWeeklyPeriodBounds(anchorDate: string): PeriodBounds {
  const { weekStart, weekEnd } = getMondayToSundayWeek(anchorDate);
  const prevStartDate = addDaysToDateString(weekStart, -7);
  const prevEndDate = addDaysToDateString(weekEnd, -7);
  return {
    period: "weekly",
    startDate: weekStart,
    endDate: weekEnd,
    prevStartDate,
    prevEndDate,
    totalDays: 7,
    label: `${weekStart} to ${weekEnd}`,
    prevLabel: `${prevStartDate} to ${prevEndDate}`,
  };
}

export function isValidMonthString(month: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(month)) return false;
  const parts = month.split("-").map(Number);
  const y = parts[0];
  const m = parts[1];
  return (
    y !== undefined &&
    m !== undefined &&
    Number.isInteger(y) &&
    Number.isInteger(m) &&
    m >= 1 &&
    m <= 12
  );
}

function getMonthLastDay(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

export function getMonthlyPeriodBounds(month: string): PeriodBounds {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const lastDay = getMonthLastDay(y, m);
  const startDate = `${month}-01`;
  const endDate = `${month}-${String(lastDay).padStart(2, "0")}`;

  const prevYear = m === 1 ? y - 1 : y;
  const prevMonthNum = m === 1 ? 12 : m - 1;
  const prevMonth = `${String(prevYear).padStart(4, "0")}-${String(prevMonthNum).padStart(2, "0")}`;
  const prevLastDay = getMonthLastDay(prevYear, prevMonthNum);
  const prevStartDate = `${prevMonth}-01`;
  const prevEndDate = `${prevMonth}-${String(prevLastDay).padStart(2, "0")}`;

  return {
    period: "monthly",
    startDate,
    endDate,
    prevStartDate,
    prevEndDate,
    totalDays: lastDay,
    label: month,
    prevLabel: prevMonth,
  };
}

export function enumerateDates(startDate: string, endDate: string): string[] {
  if (!isValidIsoDateString(startDate) || !isValidIsoDateString(endDate) || startDate > endDate) {
    return [];
  }
  const dates: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate) {
    dates.push(cursor);
    cursor = addDaysToDateString(cursor, 1);
  }
  return dates;
}

function extractLocalMinutesOfDay(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const hh = Number(parts.find((p) => p.type === "hour")?.value ?? "0") % 24;
  const mm = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return hh * 60 + mm;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function avgOrNull(values: ReadonlyArray<number>, decimals = 1): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  const factor = 10 ** decimals;
  return Math.round((sum / values.length) * factor) / factor;
}

export interface AnalyticsHabitDef {
  key: string;
  label: string;
  kind: "DAILY" | "WEEKLY";
  targetCount: number | null;
}

export interface AnalyticsPeriodInput {
  period: AnalyticsPeriodMode;
  startDate: string;
  endDate: string;
  timezone?: string;
  habits: ReadonlyArray<AnalyticsHabitDef>;
  habitLogs: ReadonlyArray<{
    habitKey: string;
    logDate: string;
    quantity?: number;
    source?: string;
    sourceRecordId?: string | null;
    mealId?: string | null;
  }>;
  hydrationEntries: ReadonlyArray<{ logDate: string; amountMl: number }>;
  targets: {
    waterMl: number | null;
    proteinG: number | null;
    fibreG: number | null;
    kcal: number | null;
    weightKg: number | null;
    sleepMin: number | null;
  };
  meals: ReadonlyArray<{
    logDate: string;
    mealType?: string | null;
    satisfaction: number | null;
    fullness: number | null;
    items: ReadonlyArray<{ nutrients: Record<string, number | null> }>;
  }>;
  weightEntries: ReadonlyArray<{ logDate: string; measuredAt: Date; weightKg: number }>;
  sleepEntries: ReadonlyArray<{ logDate: string; sleepStart: Date; wakeAt: Date; durationMinutes: number }>;
  outdoorEntries: ReadonlyArray<{ logDate: string; durationMinutes: number }>;
  checkins: ReadonlyArray<{
    logDate: string;
    energy: number | null;
    appetite: number | null;
    moodOrWellness: number | null;
  }>;
  activitySummaries?: ReadonlyArray<{
    logDate: string;
    steps: number | null;
    distanceMeters?: number | null;
    activeCaloriesKcal?: number | null;
    restingHeartRateBpm?: number | null;
    spo2Pct?: number | null;
  }>;
  supplementLogs: ReadonlyArray<{ logDate: string; status: "TAKEN" | "SKIPPED" }>;
  workoutSessions: ReadonlyArray<{ logDate: string; category: string; durationMinutes: number }>;
  expenses: ReadonlyArray<{ logDate: string; amountInr: number; category: ExpenseCategoryKey }>;
  monthlyFoodBudgetInr: number | null;
  wasteEntries: ReadonlyArray<{ logDate: string; quantityDelta: number }>;
}

export interface PeriodAnalyticsSummary {
  period: AnalyticsPeriodMode;
  startDate: string;
  endDate: string;
  totalDays: number;
  dataQuality: {
    activeDays: number;
    minDaysRequired: number;
    hasEnoughData: boolean;
  };
  habitsAndHydration: {
    dailyHabits: Array<{
      key: string;
      label: string;
      daysCompleted: number;
      totalDays: number;
      consistencyPct: number;
    }>;
    weeklyHabits: Array<{
      key: string;
      label: string;
      daysCompleted: number;
      targetCount: number | null;
      periodTargetCount: number | null;
      targetAttainmentPct: number | null;
    }>;
    avgDailyWaterMl: number | null;
    waterTargetMl: number | null;
    daysWaterTargetMet: number;
    daysWithWaterLogged: number;
  };
  nutritionAndMeals: {
    isEstimate: true;
    daysWithMeals: number;
    totalMeals: number;
    avgDailyProteinG: number | null;
    avgDailyFibreG: number | null;
    avgDailyKcal: number | null;
    proteinTargetG: number | null;
    fibreTargetG: number | null;
    kcalTarget: number | null;
    missingDataItemCount: number;
    avgSatisfaction: number | null;
    avgFullness: number | null;
    satisfactionCount: number;
    fullnessCount: number;
  };
  health: {
    weight: {
      entryCount: number;
      avgKg: number | null;
      targetKg: number | null;
      distanceFromTargetKg: number | null;
    };
    sleep: {
      entryCount: number;
      avgDurationMinutes: number | null;
      targetMinutes: number | null;
      avgBedtime: string | null;
      avgWakeTime: string | null;
    };
    outdoor: {
      entryCount: number;
      totalMinutes: number;
      avgDailyMinutes: number | null;
    };
    checkins: {
      entryCount: number;
      avgEnergy: number | null;
      avgAppetite: number | null;
      avgWellness: number | null;
    };
    activity?: {
      daysLogged: number;
      avgSteps: number | null;
      avgDistanceMeters: number | null;
      avgRestingHrBpm: number | null;
    };
  };
  supplementsAndWorkouts: {
    supplements: {
      takenCount: number;
      skippedCount: number;
      adherencePct: number | null;
    };
    workouts: {
      totalSessions: number;
      totalMinutes: number;
      byCategory: Array<{ category: string; count: number; totalMinutes: number }>;
      strengthSessions: number;
      strengthTarget: number | null;
    };
  };
  expensesAndInventory: MonthlyExpenseSummary & {
    wasteEntryCount: number;
    wasteTotalQty: number;
  };
  dailySeries: Array<{
    date: string;
    proteinG: number | null;
    kcal: number | null;
    waterMl: number;
    weightKg: number | null;
    habitsCompleted: number;
    sleepMinutes: number | null;
    spentInr: number;
  }>;
  patterns: {
    breakfastVsProtein: {
      breakfastDays: number;
      nonBreakfastDays: number;
      avgProteinWithBreakfastG: number | null;
      avgProteinWithoutBreakfastG: number | null;
      hasEnoughData: boolean;
    };
    workoutVsHydrationAndEnergy: {
      workoutDays: number;
      restDays: number;
      avgWaterOnWorkoutDaysMl: number | null;
      avgWaterOnRestDaysMl: number | null;
      avgEnergyOnWorkoutDays: number | null;
      avgEnergyOnRestDays: number | null;
      hasEnoughData: boolean;
    };
    outsideFoodSpendShare: {
      outsideFoodInr: number;
      totalSpentInr: number;
      outsideFoodPct: number | null;
      hasEnoughData: boolean;
    };
  };
}

export function computePeriodAnalytics(input: AnalyticsPeriodInput): PeriodAnalyticsSummary {
  const tz = input.timezone || DEFAULT_TIMEZONE;
  const dates = enumerateDates(input.startDate, input.endDate);
  const totalDays = dates.length || (input.period === "weekly" ? 7 : 30);
  const minDaysRequired = input.period === "weekly" ? 5 : 10;

  const activeDateSet = new Set<string>();

  // 1. Habits & Hydration (reconcile quantities & daily required thresholds consistently with Home)
  for (const log of input.habitLogs) {
    activeDateSet.add(log.logDate);
  }
  const qtyByHabitDate = aggregateHabitQuantitiesByDate(
    input.habitLogs.map((l) => ({
      habitKey: l.habitKey,
      logDate: parseDateStringToUtcDate(l.logDate),
      quantity: l.quantity ?? 1,
      source: l.source ?? "MANUAL",
      sourceRecordId: l.sourceRecordId ?? null,
      mealId: l.mealId ?? null,
    }))
  );

  const dailyHabitKeys = new Set(
    input.habits.filter((h) => h.kind === "DAILY").map((h) => h.key)
  );
  const habitsPerDayCount = new Map<string, number>();
  for (const hKey of dailyHabitKeys) {
    const req = getDailyRequiredQuantity(hKey);
    const dateMap = qtyByHabitDate.get(hKey);
    if (!dateMap) continue;
    for (const [dStr, qty] of dateMap.entries()) {
      if (qty >= req) {
        habitsPerDayCount.set(dStr, (habitsPerDayCount.get(dStr) ?? 0) + 1);
      }
    }
  }

  const dailyHabits = input.habits
    .filter((h) => h.kind === "DAILY")
    .map((h) => {
      const req = getDailyRequiredQuantity(h.key);
      const dateMap = qtyByHabitDate.get(h.key);
      let daysCompleted = 0;
      if (dateMap) {
        for (const qty of dateMap.values()) {
          if (qty >= req) daysCompleted += 1;
        }
      }
      return {
        key: h.key,
        label: h.label,
        daysCompleted,
        totalDays,
        consistencyPct: totalDays > 0 ? Math.round((daysCompleted / totalDays) * 100) : 0,
      };
    });

  const weeklyHabits = input.habits
    .filter((h) => h.kind === "WEEKLY")
    .map((h) => {
      const dateMap = qtyByHabitDate.get(h.key);
      let daysCompleted = 0;
      if (dateMap) {
        for (const qty of dateMap.values()) {
          if (qty >= 1) daysCompleted += 1;
        }
      }
      const periodTargetCount =
        h.targetCount !== null
          ? input.period === "weekly"
            ? h.targetCount
            : Math.max(1, Math.round((h.targetCount * totalDays) / 7))
          : null;
      const targetAttainmentPct =
        periodTargetCount && periodTargetCount > 0
          ? Math.round((daysCompleted / periodTargetCount) * 100)
          : null;
      return {
        key: h.key,
        label: h.label,
        daysCompleted,
        targetCount: h.targetCount,
        periodTargetCount,
        targetAttainmentPct,
      };
    });

  const waterByDay = new Map<string, number>();
  for (const w of input.hydrationEntries) {
    activeDateSet.add(w.logDate);
    waterByDay.set(w.logDate, (waterByDay.get(w.logDate) ?? 0) + w.amountMl);
  }
  const waterDays = Array.from(waterByDay.values());
  const avgDailyWaterMl = avgOrNull(waterDays, 0);
  const daysWaterTargetMet =
    input.targets.waterMl !== null
      ? waterDays.filter((ml) => ml >= input.targets.waterMl!).length
      : 0;

  // 2. Nutrition & Meals
  const mealItemsByDay = new Map<string, Array<Record<string, number | null>>>();
  const satisfactions: number[] = [];
  const fullnesses: number[] = [];

  for (const meal of input.meals) {
    activeDateSet.add(meal.logDate);
    const list = mealItemsByDay.get(meal.logDate) ?? [];
    for (const item of meal.items) {
      list.push(item.nutrients);
    }
    mealItemsByDay.set(meal.logDate, list);
    if (meal.satisfaction !== null) satisfactions.push(meal.satisfaction);
    if (meal.fullness !== null) fullnesses.push(meal.fullness);
  }

  const dailyProteinVals: number[] = [];
  const dailyFibreVals: number[] = [];
  const dailyKcalVals: number[] = [];
  const dayNutritionMap = new Map<string, { proteinG: number | null; kcal: number | null }>();
  let missingDataItemCount = 0;

  for (const [date, items] of mealItemsByDay.entries()) {
    const summed = sumNutrients(items);
    const p = summed.totals["protein"] ?? summed.totals["protein_g"] ?? null;
    const f = summed.totals["fibre"] ?? summed.totals["fibre_g"] ?? null;
    const k = summed.totals["kcal"] ?? summed.totals["energy_kcal"] ?? null;
    if (p !== null) dailyProteinVals.push(p);
    if (f !== null) dailyFibreVals.push(f);
    if (k !== null) dailyKcalVals.push(k);
    dayNutritionMap.set(date, { proteinG: p, kcal: k });
    const pMissing =
      summed.totals["protein"] !== undefined
        ? (summed.missingCounts["protein"] ?? 0)
        : (summed.missingCounts["protein_g"] ?? 0);
    const fMissing =
      summed.totals["fibre"] !== undefined
        ? (summed.missingCounts["fibre"] ?? 0)
        : (summed.missingCounts["fibre_g"] ?? 0);
    const kMissing =
      summed.totals["kcal"] !== undefined
        ? (summed.missingCounts["kcal"] ?? 0)
        : (summed.missingCounts["energy_kcal"] ?? 0);
    missingDataItemCount += Math.max(pMissing, fMissing, kMissing);
  }

  // 3. Health
  const weightsByDay = new Map<string, number[]>();
  const allWeights: number[] = [];
  for (const w of input.weightEntries) {
    activeDateSet.add(w.logDate);
    allWeights.push(w.weightKg);
    const arr = weightsByDay.get(w.logDate) ?? [];
    arr.push(w.weightKg);
    weightsByDay.set(w.logDate, arr);
  }
  const avgWeightKg = avgOrNull(allWeights, 2);
  const distanceFromTargetKg =
    avgWeightKg !== null && input.targets.weightKg !== null
      ? round2(avgWeightKg - input.targets.weightKg)
      : null;

  const sleepDurations: number[] = [];
  const bedtimeMins: number[] = [];
  const wakeMins: number[] = [];
  const sleepByDay = new Map<string, number>();
  for (const s of input.sleepEntries) {
    activeDateSet.add(s.logDate);
    sleepDurations.push(s.durationMinutes);
    bedtimeMins.push(extractLocalMinutesOfDay(s.sleepStart, tz));
    wakeMins.push(extractLocalMinutesOfDay(s.wakeAt, tz));
    sleepByDay.set(s.logDate, (sleepByDay.get(s.logDate) ?? 0) + s.durationMinutes);
  }
  const avgBedMin = circularMeanTimeMinutes(bedtimeMins);
  const avgWakeMin = circularMeanTimeMinutes(wakeMins);

  const outdoorTotalMin = input.outdoorEntries.reduce((sum, o) => {
    activeDateSet.add(o.logDate);
    return sum + o.durationMinutes;
  }, 0);

  const energies: number[] = [];
  const appetites: number[] = [];
  const wellnesses: number[] = [];
  for (const c of input.checkins) {
    activeDateSet.add(c.logDate);
    if (c.energy !== null) energies.push(c.energy);
    if (c.appetite !== null) appetites.push(c.appetite);
    if (c.moodOrWellness !== null) wellnesses.push(c.moodOrWellness);
  }

  // 4. Supplements & Workouts
  let takenCount = 0;
  let skippedCount = 0;
  for (const s of input.supplementLogs) {
    activeDateSet.add(s.logDate);
    if (s.status === "TAKEN") takenCount += 1;
    else if (s.status === "SKIPPED") skippedCount += 1;
  }
  const adherencePct =
    takenCount + skippedCount > 0
      ? Math.round((takenCount / (takenCount + skippedCount)) * 100)
      : null;

  const workoutCatMap = new Map<string, { count: number; totalMinutes: number }>();
  let totalWorkoutMin = 0;
  let strengthSessions = 0;
  for (const w of input.workoutSessions) {
    activeDateSet.add(w.logDate);
    totalWorkoutMin += w.durationMinutes;
    if (w.category === "STRENGTH") strengthSessions += 1;
    const prev = workoutCatMap.get(w.category) ?? { count: 0, totalMinutes: 0 };
    prev.count += 1;
    prev.totalMinutes += w.durationMinutes;
    workoutCatMap.set(w.category, prev);
  }
  const strengthHabit = input.habits.find((h) => h.key === "strength_training");
  const strengthTarget =
    strengthHabit?.targetCount !== undefined && strengthHabit.targetCount !== null
      ? input.period === "weekly"
        ? strengthHabit.targetCount
        : Math.max(1, Math.round((strengthHabit.targetCount * totalDays) / 7))
      : null;

  // 5. Expenses & Inventory Waste
  const spentByDay = new Map<string, number>();
  for (const e of input.expenses) {
    activeDateSet.add(e.logDate);
    spentByDay.set(e.logDate, (spentByDay.get(e.logDate) ?? 0) + e.amountInr);
  }
  const expenseSummary = summarizeMonthlyExpenses(
    input.expenses,
    input.period === "monthly" ? input.monthlyFoodBudgetInr : null
  );
  const wasteTotalQty = round2(
    input.wasteEntries.reduce((sum, w) => sum + Math.abs(w.quantityDelta), 0)
  );

  // Daily series for charts
  const dailySeries = dates.map((date) => {
    const nut = dayNutritionMap.get(date);
    const dayWeights = weightsByDay.get(date);
    return {
      date,
      proteinG: nut?.proteinG ?? null,
      kcal: nut?.kcal ?? null,
      waterMl: waterByDay.get(date) ?? 0,
      weightKg: dayWeights ? avgOrNull(dayWeights, 2) : null,
      habitsCompleted: habitsPerDayCount.get(date) ?? 0,
      sleepMinutes: sleepByDay.get(date) ?? null,
      spentInr: round2(spentByDay.get(date) ?? 0),
    };
  });

  return {
    period: input.period,
    startDate: input.startDate,
    endDate: input.endDate,
    totalDays,
    dataQuality: {
      activeDays: activeDateSet.size,
      minDaysRequired,
      hasEnoughData: activeDateSet.size >= minDaysRequired,
    },
    habitsAndHydration: {
      dailyHabits,
      weeklyHabits,
      avgDailyWaterMl,
      waterTargetMl: input.targets.waterMl,
      daysWaterTargetMet,
      daysWithWaterLogged: waterDays.length,
    },
    nutritionAndMeals: {
      isEstimate: true,
      daysWithMeals: mealItemsByDay.size,
      totalMeals: input.meals.length,
      avgDailyProteinG: avgOrNull(dailyProteinVals, 1),
      avgDailyFibreG: avgOrNull(dailyFibreVals, 1),
      avgDailyKcal: avgOrNull(dailyKcalVals, 0),
      proteinTargetG: input.targets.proteinG,
      fibreTargetG: input.targets.fibreG,
      kcalTarget: input.targets.kcal,
      missingDataItemCount,
      avgSatisfaction: avgOrNull(satisfactions, 2),
      avgFullness: avgOrNull(fullnesses, 2),
      satisfactionCount: satisfactions.length,
      fullnessCount: fullnesses.length,
    },
    health: {
      weight: {
        entryCount: allWeights.length,
        avgKg: avgWeightKg,
        targetKg: input.targets.weightKg,
        distanceFromTargetKg,
      },
      sleep: {
        entryCount: sleepDurations.length,
        avgDurationMinutes: avgOrNull(sleepDurations, 0),
        targetMinutes: input.targets.sleepMin,
        avgBedtime: avgBedMin !== null ? formatMinutesAsHHMM(avgBedMin) : null,
        avgWakeTime: avgWakeMin !== null ? formatMinutesAsHHMM(avgWakeMin) : null,
      },
      outdoor: {
        entryCount: input.outdoorEntries.length,
        totalMinutes: outdoorTotalMin,
        avgDailyMinutes:
          input.outdoorEntries.length > 0 ? round1(outdoorTotalMin / totalDays) : null,
      },
      checkins: {
        entryCount: input.checkins.length,
        avgEnergy: avgOrNull(energies, 2),
        avgAppetite: avgOrNull(appetites, 2),
        avgWellness: avgOrNull(wellnesses, 2),
      },
      ...(input.activitySummaries && input.activitySummaries.length > 0
        ? (() => {
            const stepsArr: number[] = [];
            const distArr: number[] = [];
            const hrArr: number[] = [];
            for (const a of input.activitySummaries!) {
              activeDateSet.add(a.logDate);
              if (a.steps != null) stepsArr.push(a.steps);
              if (a.distanceMeters != null) distArr.push(a.distanceMeters);
              if (a.restingHeartRateBpm != null) hrArr.push(a.restingHeartRateBpm);
            }
            return {
              activity: {
                daysLogged: input.activitySummaries!.length,
                avgSteps: avgOrNull(stepsArr, 0),
                avgDistanceMeters: avgOrNull(distArr, 0),
                avgRestingHrBpm: avgOrNull(hrArr, 0),
              },
            };
          })()
        : {}),
    },
    supplementsAndWorkouts: {
      supplements: {
        takenCount,
        skippedCount,
        adherencePct,
      },
      workouts: {
        totalSessions: input.workoutSessions.length,
        totalMinutes: totalWorkoutMin,
        byCategory: Array.from(workoutCatMap.entries())
          .map(([category, v]) => ({ category, ...v }))
          .sort((a, b) => b.count - a.count),
        strengthSessions,
        strengthTarget,
      },
    },
    expensesAndInventory: {
      ...expenseSummary,
      wasteEntryCount: input.wasteEntries.length,
      wasteTotalQty,
    },
    dailySeries,
    patterns: (() => {
      const minGroup = input.period === "monthly" ? 3 : 2;
      const breakfastDaySet = new Set<string>();
      for (const m of input.meals) {
        if (m.mealType === "BREAKFAST") {
          breakfastDaySet.add(m.logDate);
        }
      }
      const proteinWithBreakfast: number[] = [];
      const proteinWithoutBreakfast: number[] = [];
      for (const [dateStr, nut] of dayNutritionMap.entries()) {
        if (nut.proteinG === null) continue;
        if (breakfastDaySet.has(dateStr)) {
          proteinWithBreakfast.push(nut.proteinG);
        } else {
          proteinWithoutBreakfast.push(nut.proteinG);
        }
      }

      const workoutDaySet = new Set<string>(input.workoutSessions.map((w) => w.logDate));
      const waterOnWorkout: number[] = [];
      const waterOnRest: number[] = [];
      for (const [dateStr, ml] of waterByDay.entries()) {
        if (ml <= 0) continue;
        if (workoutDaySet.has(dateStr)) {
          waterOnWorkout.push(ml);
        } else {
          waterOnRest.push(ml);
        }
      }

      const energyOnWorkout: number[] = [];
      const energyOnRest: number[] = [];
      for (const c of input.checkins) {
        if (c.energy == null) continue;
        if (workoutDaySet.has(c.logDate)) {
          energyOnWorkout.push(c.energy);
        } else {
          energyOnRest.push(c.energy);
        }
      }

      const outsideFoodInr = round2(
        input.expenses
          .filter((e) => e.category === "EATING_OUT")
          .reduce((sum, e) => sum + e.amountInr, 0)
      );
      const totalSpentInr = expenseSummary.totalSpentInr;
      const outsideFoodPct =
        totalSpentInr > 0 ? Math.round((outsideFoodInr / totalSpentInr) * 100) : null;

      return {
        breakfastVsProtein: {
          breakfastDays: proteinWithBreakfast.length,
          nonBreakfastDays: proteinWithoutBreakfast.length,
          avgProteinWithBreakfastG: avgOrNull(proteinWithBreakfast, 1),
          avgProteinWithoutBreakfastG: avgOrNull(proteinWithoutBreakfast, 1),
          hasEnoughData:
            proteinWithBreakfast.length >= minGroup && proteinWithoutBreakfast.length >= minGroup,
        },
        workoutVsHydrationAndEnergy: {
          workoutDays: waterOnWorkout.length,
          restDays: waterOnRest.length,
          avgWaterOnWorkoutDaysMl: avgOrNull(waterOnWorkout, 0),
          avgWaterOnRestDaysMl: avgOrNull(waterOnRest, 0),
          avgEnergyOnWorkoutDays: avgOrNull(energyOnWorkout, 2),
          avgEnergyOnRestDays: avgOrNull(energyOnRest, 2),
          hasEnoughData: waterOnWorkout.length >= minGroup && waterOnRest.length >= minGroup,
        },
        outsideFoodSpendShare: {
          outsideFoodInr,
          totalSpentInr,
          outsideFoodPct,
          hasEnoughData: totalSpentInr > 0 && input.expenses.length >= 2,
        },
      };
    })(),
  };
}

export interface AnalyticsComparisonDeltas {
  waterAvgDeltaMl: number | null;
  proteinAvgDeltaG: number | null;
  kcalAvgDelta: number | null;
  weightAvgDeltaKg: number | null;
  sleepAvgDeltaMinutes: number | null;
  workoutSessionsDelta: number;
  spentDeltaInr: number;
}

export interface AnalyticsReportResponse {
  current: PeriodAnalyticsSummary;
  previous: PeriodAnalyticsSummary;
  comparison: AnalyticsComparisonDeltas;
}

function diffOrNull(a: number | null, b: number | null, decimals = 1): number | null {
  if (a === null || b === null) return null;
  const factor = 10 ** decimals;
  return Math.round((a - b) * factor) / factor;
}

export function buildAnalyticsReport(
  currentInput: AnalyticsPeriodInput,
  previousInput: AnalyticsPeriodInput
): AnalyticsReportResponse {
  const current = computePeriodAnalytics(currentInput);
  const previous = computePeriodAnalytics(previousInput);

  return {
    current,
    previous,
    comparison: {
      waterAvgDeltaMl: diffOrNull(
        current.habitsAndHydration.avgDailyWaterMl,
        previous.habitsAndHydration.avgDailyWaterMl,
        0
      ),
      proteinAvgDeltaG: diffOrNull(
        current.nutritionAndMeals.avgDailyProteinG,
        previous.nutritionAndMeals.avgDailyProteinG,
        1
      ),
      kcalAvgDelta: diffOrNull(
        current.nutritionAndMeals.avgDailyKcal,
        previous.nutritionAndMeals.avgDailyKcal,
        0
      ),
      weightAvgDeltaKg: diffOrNull(
        current.health.weight.avgKg,
        previous.health.weight.avgKg,
        2
      ),
      sleepAvgDeltaMinutes: diffOrNull(
        current.health.sleep.avgDurationMinutes,
        previous.health.sleep.avgDurationMinutes,
        0
      ),
      workoutSessionsDelta:
        current.supplementsAndWorkouts.workouts.totalSessions -
        previous.supplementsAndWorkouts.workouts.totalSessions,
      spentDeltaInr: round2(
        current.expensesAndInventory.totalSpentInr - previous.expensesAndInventory.totalSpentInr
      ),
    },
  };
}
