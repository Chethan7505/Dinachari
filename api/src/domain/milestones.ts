export type MilestoneKindValue = "WEIGHT" | "STRENGTH";

export interface MilestoneRecord {
  id: string;
  kind: MilestoneKindValue;
  title: string;
  exerciseId: string | null;
  exerciseName: string | null;
  targetValue: number;
  unit: string;
  startValue: number | null;
  achievedAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface EvaluatedMilestone extends MilestoneRecord {
  currentValue: number | null;
  progressPct: number | null;
  isReachedByData: boolean;
  statusLabel: string;
}

export interface WeightCheckpointSuggestion {
  title: string;
  targetValue: number;
  unit: "kg";
  startValue: number;
  notes: string;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Evaluates a user's milestones against their real 7-day rolling weight average
 * (for WEIGHT milestones — smoothing daily water fluctuations) and their best
 * recorded set weight or reps (for STRENGTH milestones).
 */
export function evaluateMilestones(input: {
  milestones: MilestoneRecord[];
  rolling7DayWeightKg: number | null;
  latestWeightKg: number | null;
  exerciseBestById: Map<string, { bestWeightKg: number | null; bestReps: number | null }>;
}): EvaluatedMilestone[] {
  const effectiveWeight = input.rolling7DayWeightKg ?? input.latestWeightKg;

  return input.milestones.map((m) => {
    if (m.kind === "WEIGHT") {
      const current = effectiveWeight !== null ? round1(effectiveWeight) : null;
      if (current === null) {
        return {
          ...m,
          currentValue: null,
          progressPct: m.achievedAt ? 100 : 0,
          isReachedByData: Boolean(m.achievedAt),
          statusLabel: m.achievedAt ? "Achieved" : "Log a few weights to track your 7-day trend",
        };
      }

      const start = m.startValue ?? current;
      const goingUp = m.targetValue >= start;
      const reached = goingUp ? current >= m.targetValue : current <= m.targetValue;

      let pct = 0;
      const span = Math.abs(m.targetValue - start);
      if (reached || m.achievedAt) {
        pct = 100;
      } else if (span > 0.05) {
        const covered = goingUp ? current - start : start - current;
        pct = Math.max(0, Math.min(99, Math.round((covered / span) * 100)));
      }

      const diff = round1(Math.abs(m.targetValue - current));
      return {
        ...m,
        currentValue: current,
        progressPct: pct,
        isReachedByData: reached || Boolean(m.achievedAt),
        statusLabel:
          reached || m.achievedAt
            ? "Checkpoint reached (7-day avg)"
            : `${diff} ${m.unit} from checkpoint (7-day avg ${current} ${m.unit})`,
      };
    }

    // STRENGTH milestone
    const best = m.exerciseId ? input.exerciseBestById.get(m.exerciseId) : undefined;
    const isRepsUnit = m.unit.toLowerCase().includes("rep");
    const current = best
      ? isRepsUnit
        ? best.bestReps
        : best.bestWeightKg
      : null;

    if (current === null) {
      return {
        ...m,
        currentValue: null,
        progressPct: m.achievedAt ? 100 : 0,
        isReachedByData: Boolean(m.achievedAt),
        statusLabel: m.achievedAt ? "Achieved" : "Log a workout set to track progress",
      };
    }

    const reached = current >= m.targetValue;
    const start = m.startValue ?? 0;
    const span = Math.max(0.01, m.targetValue - start);
    const pct = reached || m.achievedAt
      ? 100
      : Math.max(0, Math.min(99, Math.round(((current - start) / span) * 100)));

    return {
      ...m,
      currentValue: round1(current),
      progressPct: pct,
      isReachedByData: reached || Boolean(m.achievedAt),
      statusLabel:
        reached || m.achievedAt
          ? "Milestone reached"
          : `Best so far: ${round1(current)} / ${m.targetValue} ${m.unit}`,
    };
  });
}

/**
 * Generates up to 3 gentle 1–2 kg weight checkpoints toward a goal weight.
 * Suppressed for specialisedNeedsFlag = true or aggressive LOSE goals to keep
 * tone calm, supportive, and non-clinical.
 */
export function suggestWeightCheckpoints(input: {
  rolling7DayWeightKg: number | null;
  targetWeightKg: number | null;
  goalDirection: string | null;
  specialisedNeedsFlag: boolean;
}): WeightCheckpointSuggestion[] {
  if (input.specialisedNeedsFlag) return [];
  if (input.rolling7DayWeightKg === null || input.targetWeightKg === null) return [];
  if (input.goalDirection === "LOSE") return [];

  const current = round1(input.rolling7DayWeightKg);
  const target = round1(input.targetWeightKg);
  const delta = target - current;
  if (delta < 0.8) return [];

  const step = delta <= 4 ? 1 : 2;
  const suggestions: WeightCheckpointSuggestion[] = [];
  let next = round1(current + step);
  let idx = 1;
  while (next < target && suggestions.length < 3) {
    suggestions.push({
      title: `Gentle checkpoint #${idx}: ${next} kg (7-day avg)`,
      targetValue: next,
      unit: "kg",
      startValue: current,
      notes: "Evaluated against your 7-day rolling weight average to smooth daily water shifts.",
    });
    next = round1(next + step);
    idx += 1;
  }

  if (suggestions.length < 3 && (suggestions.length === 0 || suggestions[suggestions.length - 1]!.targetValue < target)) {
    suggestions.push({
      title: `Goal checkpoint: ${target} kg (7-day avg)`,
      targetValue: target,
      unit: "kg",
      startValue: current,
      notes: "Steady long-term target evaluated via 7-day rolling average.",
    });
  }

  return suggestions;
}
