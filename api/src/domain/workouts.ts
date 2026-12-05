/**
 * Pure domain logic for Workout & Fitness Tracking:
 * - Initial reusable exercise library
 * - Strength habit qualification rules (Walking / Incomplete / Cancelled never count as Strength)
 * - Weekly workout summary & configurable target progress
 * - Exercise progression history (reps, weight, duration, distance, volume)
 */

export type WorkoutCategoryKey =
  | "STRENGTH"
  | "CARDIO"
  | "WALKING"
  | "RUNNING"
  | "CYCLING"
  | "MOBILITY"
  | "SPORTS"
  | "OTHER";

export type ExerciseMetricTypeKey = "REPS" | "DURATION" | "DISTANCE";
export type WorkoutStatusKey = "COMPLETED" | "INCOMPLETE" | "CANCELLED";

export interface DefaultExerciseSeed {
  name: string;
  category: WorkoutCategoryKey;
  muscleGroup: string | null;
  equipment: string | null;
  metricType: ExerciseMetricTypeKey;
  description: string;
}

export const DEFAULT_EXERCISES: readonly DefaultExerciseSeed[] = [
  {
    name: "Push-ups",
    category: "STRENGTH",
    muscleGroup: "Chest & Triceps",
    equipment: "Bodyweight",
    metricType: "REPS",
    description: "Classic upper-body push exercise.",
  },
  {
    name: "Squats",
    category: "STRENGTH",
    muscleGroup: "Legs & Glutes",
    equipment: "Bodyweight",
    metricType: "REPS",
    description: "Lower-body compound movement.",
  },
  {
    name: "Lunges",
    category: "STRENGTH",
    muscleGroup: "Legs & Glutes",
    equipment: "Bodyweight",
    metricType: "REPS",
    description: "Unilateral lower-body strength exercise.",
  },
  {
    name: "Plank",
    category: "STRENGTH",
    muscleGroup: "Core",
    equipment: "Bodyweight",
    metricType: "DURATION",
    description: "Isometric core stability hold.",
  },
  {
    name: "Dumbbell rows",
    category: "STRENGTH",
    muscleGroup: "Back",
    equipment: "Dumbbells",
    metricType: "REPS",
    description: "Upper-back pulling movement with dumbbells.",
  },
  {
    name: "Dumbbell curls",
    category: "STRENGTH",
    muscleGroup: "Biceps",
    equipment: "Dumbbells",
    metricType: "REPS",
    description: "Bicep isolation curl with dumbbells.",
  },
  {
    name: "Walking",
    category: "WALKING",
    muscleGroup: "Full body",
    equipment: "None",
    metricType: "DURATION",
    description: "Steady-pace walking session.",
  },
  {
    name: "Running",
    category: "RUNNING",
    muscleGroup: "Full body",
    equipment: "None",
    metricType: "DISTANCE",
    description: "Outdoor or treadmill running.",
  },
  {
    name: "Cycling",
    category: "CYCLING",
    muscleGroup: "Legs & Cardio",
    equipment: "Bicycle",
    metricType: "DISTANCE",
    description: "Outdoor or stationary cycling.",
  },
];

/**
 * Only COMPLETED workouts in the STRENGTH category qualify for the
 * weekly `strength_training` habit. Walking, Cardio, Incomplete, and
 * Cancelled sessions never count as strength training.
 */
export function qualifiesForStrengthHabit(
  category: WorkoutCategoryKey,
  status: WorkoutStatusKey
): boolean {
  return category === "STRENGTH" && status === "COMPLETED";
}

export interface WorkoutSessionSummaryInput {
  id: string;
  logDate: string; // YYYY-MM-DD
  category: WorkoutCategoryKey;
  status: WorkoutStatusKey;
  durationMinutes: number | null;
}

export interface WeeklyWorkoutSummary {
  weekStart: string;
  weekEnd: string;
  totalSessions: number;
  strengthSessions: number;
  cardioSessions: number;
  walkingSessions: number;
  totalDurationMinutes: number;
  strengthTarget: number;
}

/**
 * Summarizes completed workouts within [weekStart, weekEnd].
 * Incomplete and cancelled workouts are excluded from session counts.
 */
export function computeWeeklyWorkoutSummary(
  sessions: ReadonlyArray<WorkoutSessionSummaryInput>,
  weekStart: string,
  weekEnd: string,
  strengthTarget: number = 3
): WeeklyWorkoutSummary {
  const completedInWeek = sessions.filter(
    (s) =>
      s.status === "COMPLETED" &&
      s.logDate >= weekStart &&
      s.logDate <= weekEnd
  );

  let strengthSessions = 0;
  let cardioSessions = 0;
  let walkingSessions = 0;
  let totalDurationMinutes = 0;

  for (const s of completedInWeek) {
    if (s.category === "STRENGTH") strengthSessions += 1;
    else if (s.category === "WALKING") walkingSessions += 1;
    else if (s.category === "CARDIO" || s.category === "RUNNING" || s.category === "CYCLING") {
      cardioSessions += 1;
    }
    totalDurationMinutes += s.durationMinutes ?? 0;
  }

  return {
    weekStart,
    weekEnd,
    totalSessions: completedInWeek.length,
    strengthSessions,
    cardioSessions,
    walkingSessions,
    totalDurationMinutes,
    strengthTarget,
  };
}

export interface ExerciseProgressionPoint {
  sessionId: string;
  logDate: string;
  setsCount: number;
  totalReps: number;
  maxReps: number | null;
  maxWeightKg: number | null;
  totalDurationSeconds: number;
  totalDistanceMeters: number;
  totalVolumeKg: number;
}

/**
 * Computes chronological progression points for a single exercise across completed sessions.
 */
export function computeExerciseProgression(
  sessions: ReadonlyArray<{
    id: string;
    logDate: string;
    status: WorkoutStatusKey;
    exercises: ReadonlyArray<{
      exerciseId: string;
      sets: ReadonlyArray<{
        reps: number | null;
        weightKg: number | null;
        durationSeconds: number | null;
        distanceMeters: number | null;
        isWarmup: boolean;
      }>;
    }>;
  }>,
  exerciseId: string
): ExerciseProgressionPoint[] {
  const points: ExerciseProgressionPoint[] = [];

  for (const s of sessions) {
    if (s.status !== "COMPLETED") continue;
    const matchingExercises = s.exercises.filter((e) => e.exerciseId === exerciseId);
    if (matchingExercises.length === 0) continue;

    const allSets = matchingExercises.flatMap((e) => e.sets);
    const workingSets = allSets.filter((st) => !st.isWarmup);
    const setsToMeasure = workingSets.length > 0 ? workingSets : allSets;

    let totalReps = 0;
    let maxReps: number | null = null;
    let maxWeightKg: number | null = null;
    let totalDurationSeconds = 0;
    let totalDistanceMeters = 0;
    let totalVolumeKg = 0;

    for (const st of setsToMeasure) {
      if (st.reps !== null) {
        totalReps += st.reps;
        maxReps = maxReps === null ? st.reps : Math.max(maxReps, st.reps);
      }
      if (st.weightKg !== null) {
        maxWeightKg = maxWeightKg === null ? st.weightKg : Math.max(maxWeightKg, st.weightKg);
      }
      if (st.reps !== null && st.weightKg !== null) {
        totalVolumeKg += st.reps * st.weightKg;
      }
      if (st.durationSeconds !== null) {
        totalDurationSeconds += st.durationSeconds;
      }
      if (st.distanceMeters !== null) {
        totalDistanceMeters += st.distanceMeters;
      }
    }

    points.push({
      sessionId: s.id,
      logDate: s.logDate,
      setsCount: setsToMeasure.length,
      totalReps,
      maxReps,
      maxWeightKg,
      totalDurationSeconds,
      totalDistanceMeters,
      totalVolumeKg: Number(totalVolumeKg.toFixed(1)),
    });
  }

  return points.sort((a, b) => a.logDate.localeCompare(b.logDate));
}

export interface ExercisePrHint {
  exerciseId: string;
  exerciseName: string;
  metricType: ExerciseMetricTypeKey;
  sessionsLogged: number;
  bestWeightKg: number | null;
  bestReps: number | null;
  bestSetVolumeKg: number | null;
  bestDurationSeconds: number | null;
  bestDistanceMeters: number | null;
  prSummary: string | null;
  lastSessionDate: string | null;
  lastSessionSummary: string | null;
}

function formatCompactSetNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(1)));
}

function formatDurationShort(sec: number): string {
  if (sec >= 60) {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  }
  return `${sec}s`;
}

function formatDistanceShort(meters: number): string {
  if (meters >= 1000) {
    return `${Number((meters / 1000).toFixed(2))} km`;
  }
  return `${Math.round(meters)} m`;
}

/**
 * Computes per-exercise Personal Records (PRs) and last-session hints across completed sessions.
 * Pure, deterministic, and warmup-aware.
 */
export function computeExercisePrsAndLastSession(
  sessions: ReadonlyArray<{
    id: string;
    logDate: string;
    startedAt?: string | Date;
    status: WorkoutStatusKey;
    exercises: ReadonlyArray<{
      exerciseId: string;
      exerciseName?: string;
      metricType?: ExerciseMetricTypeKey;
      sets: ReadonlyArray<{
        reps: number | null;
        weightKg: number | null;
        durationSeconds: number | null;
        distanceMeters: number | null;
        isWarmup: boolean;
      }>;
    }>;
  }>
): ExercisePrHint[] {
  const completed = sessions
    .filter((s) => s.status === "COMPLETED")
    .sort((a, b) => {
      const dateCmp = b.logDate.localeCompare(a.logDate);
      if (dateCmp !== 0) return dateCmp;
      const aTime = a.startedAt ? new Date(a.startedAt).getTime() : 0;
      const bTime = b.startedAt ? new Date(b.startedAt).getTime() : 0;
      return bTime - aTime;
    });

  const accMap = new Map<
    string,
    {
      exerciseId: string;
      exerciseName: string;
      metricType: ExerciseMetricTypeKey;
      sessionsLogged: number;
      bestWeightKg: number | null;
      bestReps: number | null;
      bestSetVolumeKg: number | null;
      bestDurationSeconds: number | null;
      bestDistanceMeters: number | null;
      lastSessionDate: string | null;
      lastSessionSummary: string | null;
    }
  >();

  for (const s of completed) {
    const seenInSession = new Set<string>();

    for (const ex of s.exercises) {
      const workingSets = ex.sets.filter((st) => !st.isWarmup);
      const setsToUse = workingSets.length > 0 ? workingSets : ex.sets;
      if (setsToUse.length === 0) continue;

      const metricType: ExerciseMetricTypeKey = ex.metricType ?? "REPS";
      const existing = accMap.get(ex.exerciseId) ?? {
        exerciseId: ex.exerciseId,
        exerciseName: ex.exerciseName ?? "Exercise",
        metricType,
        sessionsLogged: 0,
        bestWeightKg: null,
        bestReps: null,
        bestSetVolumeKg: null,
        bestDurationSeconds: null,
        bestDistanceMeters: null,
        lastSessionDate: null,
        lastSessionSummary: null,
      };

      if (!seenInSession.has(ex.exerciseId)) {
        existing.sessionsLogged += 1;
        seenInSession.add(ex.exerciseId);
      }

      for (const st of setsToUse) {
        if (st.weightKg !== null && st.weightKg > 0) {
          existing.bestWeightKg =
            existing.bestWeightKg === null
              ? st.weightKg
              : Math.max(existing.bestWeightKg, st.weightKg);
        }
        if (st.reps !== null && st.reps > 0) {
          existing.bestReps =
            existing.bestReps === null ? st.reps : Math.max(existing.bestReps, st.reps);
        }
        if (st.reps !== null && st.weightKg !== null && st.reps > 0 && st.weightKg > 0) {
          const vol = Number((st.reps * st.weightKg).toFixed(1));
          existing.bestSetVolumeKg =
            existing.bestSetVolumeKg === null ? vol : Math.max(existing.bestSetVolumeKg, vol);
        }
        if (st.durationSeconds !== null && st.durationSeconds > 0) {
          existing.bestDurationSeconds =
            existing.bestDurationSeconds === null
              ? st.durationSeconds
              : Math.max(existing.bestDurationSeconds, st.durationSeconds);
        }
        if (st.distanceMeters !== null && st.distanceMeters > 0) {
          existing.bestDistanceMeters =
            existing.bestDistanceMeters === null
              ? st.distanceMeters
              : Math.max(existing.bestDistanceMeters, st.distanceMeters);
        }
      }

      // First encountered session is the most recent because `completed` is sorted desc
      if (existing.lastSessionDate === null) {
        existing.lastSessionDate = s.logDate;
        const count = setsToUse.length;
        const topSet = setsToUse.reduce((best, cur) => {
          const bestScore = (best.weightKg ?? 0) * 100 + (best.reps ?? 0) + (best.durationSeconds ?? 0) + (best.distanceMeters ?? 0);
          const curScore = (cur.weightKg ?? 0) * 100 + (cur.reps ?? 0) + (cur.durationSeconds ?? 0) + (cur.distanceMeters ?? 0);
          return curScore > bestScore ? cur : best;
        }, setsToUse[0]!);

        if (metricType === "DURATION" && topSet.durationSeconds) {
          existing.lastSessionSummary = `${count}×${formatDurationShort(topSet.durationSeconds)}`;
        } else if (metricType === "DISTANCE" && topSet.distanceMeters) {
          existing.lastSessionSummary =
            count > 1
              ? `${count}×${formatDistanceShort(topSet.distanceMeters)}`
              : formatDistanceShort(topSet.distanceMeters);
        } else if (topSet.reps && topSet.weightKg && topSet.weightKg > 0) {
          existing.lastSessionSummary = `${count}×${topSet.reps} @ ${formatCompactSetNumber(topSet.weightKg)} kg`;
        } else if (topSet.reps) {
          existing.lastSessionSummary = `${count}×${topSet.reps} reps`;
        } else if (topSet.durationSeconds) {
          existing.lastSessionSummary = `${count}×${formatDurationShort(topSet.durationSeconds)}`;
        }
      }

      accMap.set(ex.exerciseId, existing);
    }
  }

  return Array.from(accMap.values()).map((item) => {
    let prSummary: string | null = null;
    if (item.metricType === "DURATION" && item.bestDurationSeconds !== null) {
      prSummary = formatDurationShort(item.bestDurationSeconds);
    } else if (item.metricType === "DISTANCE" && item.bestDistanceMeters !== null) {
      prSummary = formatDistanceShort(item.bestDistanceMeters);
    } else if (item.bestWeightKg !== null && item.bestWeightKg > 0) {
      prSummary = `${formatCompactSetNumber(item.bestWeightKg)} kg`;
    } else if (item.bestReps !== null && item.bestReps > 0) {
      prSummary = `${item.bestReps} reps`;
    } else if (item.bestDurationSeconds !== null) {
      prSummary = formatDurationShort(item.bestDurationSeconds);
    }

    return {
      ...item,
      prSummary,
    };
  });
}

